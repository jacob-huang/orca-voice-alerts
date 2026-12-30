// Orca transpiles this file when it loads: no build step.
import { hostname } from 'node:os'
import type { OrcaWorkerApi } from 'orca/worker'
import { createAlerts, nameFromId, type AlertKind, type AgentStatusEvent } from './alerts'
import { readDetails as readStatusFile, type AgentDetails } from './details'
import { createDescriber, type Workspace } from './describe'
import { aliasLabel, hostLabel } from './message'
import { DownloadError, createDownloader, downloadBlocker, megabytes, removeStaleParts } from './download'
import { installPiper } from './install'
import { asOutput, findOutput, listOutputs, nextOutput, type Output } from './outputs'
import type { OutputState } from './protocol'
import { readTurnRecord, type TurnRecord } from './transcript'
import { PIPER_BIN, PIPER_HOME, PIPER_VOICES, SYSTEM_VOICE, VOICES_DIR, createSpeaker, missingModel as missingOnDisk, modelName, playerProblem, removeStaleWavs, runnersFor, withFallback, type SpeechRunner } from './speaker'

type StartOptions = {
  readDetails?: (paneKey: string) => Promise<AgentDetails | null>
  turnRecord?: (sessionId: string, transcriptPath?: string) => Promise<TurnRecord | null>
  /** The model file that the chosen voice lacks on this machine, or null. Tests set it, to stay off the disk. */
  missingModel?: (name: string | undefined) => string | null
  /** Downloads the files that a model lacks on this machine. Absent, nothing is downloaded, so tests stay off the network. */
  download?: (model: string, signal: AbortSignal) => Promise<void>
  /** Why nothing can be downloaded now, or null. Asked before each download, so a blocker that goes away costs no wait. */
  downloadBlocked?: () => string | null
  /** Installs Piper, when `downloadBlocked` says that it is missing. Absent, nothing is installed, so tests run no program. */
  install?: (signal: AbortSignal) => Promise<void>
  /** Why Piper's sound cannot be played, with the fix, or null. Tests set it, to stay off the disk. */
  playerProblem?: () => string | null
  /** The voices that are downloaded after the chosen one, by key. Absent, only the chosen voice is downloaded. */
  voices?: string[]
  /** How long a failed download waits before the next try. */
  downloadRetryMs?: number
  /** Lists the sound outputs of this machine. Null where the player cannot choose one. Tests set it, to stay off PipeWire. */
  outputs?: (() => Promise<Output[]>) | null
  /** This machine's name, which tests set. */
  hostName?: string
  graceMs?: number
  settleMs?: number
  retryMs?: number
}

const STATUS_ITEM = 'status'
/** The key of the chosen sound output in the plugin's own store. */
const OUTPUT_KEY = 'output'
// A machine with no network asks at most this often, and only when an alert or a setting gives a reason.
const DOWNLOAD_RETRY_MS = 10 * 60_000
/** Stands for the install of Piper where a model name stands for a download. */
const INSTALL = 'piper'

export function start(orca: OrcaWorkerApi, runner: SpeechRunner, options: StartOptions = {}) {
  const readSettings = async () => (await orca.host.call('settings.get')).settings

  type Settings = Awaited<ReturnType<typeof readSettings>>
  const voiceName = (settings: Settings) => (typeof settings.voice === 'string' ? settings.voice : undefined)
  const missingModel = options.missingModel ?? missingOnDisk
  // Only pw-play, the Linux player, can be told where to play.
  const outputs = options.outputs !== undefined ? options.outputs : process.platform === 'linux' ? listOutputs : null
  // The choice is kept in the plugin's own store, not in a setting: Settings can show only a fixed list,
  // and the outputs differ on each machine. The panel shows them in a list, and writes the choice here.
  const chosenOutput = async () => asOutput(await orca.storage.get(OUTPUT_KEY).catch(() => null))

  const NOTES = {
    platform: "Voice Alerts can choose a sound output on Linux only. On this machine the alerts play on the system's sound output.",
    systemVoice: "The system voice always plays on the system's sound output. Choose a Piper voice in Settings to use this output.",
    list: "Voice Alerts could not list the sound outputs of this machine, so the alerts play on the system's sound output.",
    away: (label: string) => `${label} is not connected now, so the alerts play on the system's sound output.`
  }

  let lastListError: string | undefined
  /** Where the alerts play now, and where they could: for the panel, and for the player's target. */
  const outputState = async (settings: Settings): Promise<OutputState> => {
    const chosen = await chosenOutput()
    if (!outputs) return { supported: false, outputs: [], chosen, note: NOTES.platform }
    let list: Output[]
    try {
      list = await outputs()
    } catch (error) {
      // Once for each reason: an open panel asks every few seconds.
      const reason = error instanceof Error ? error.message : String(error)
      if (reason !== lastListError) orca.log(`could not list the sound outputs: ${reason}`)
      lastListError = reason
      return { supported: true, outputs: [], chosen, note: NOTES.list }
    }
    lastListError = undefined
    if (!chosen) return { supported: true, outputs: list, chosen: null, note: null }
    const found = findOutput(list, chosen)
    const note = voiceName(settings) === SYSTEM_VOICE ? NOTES.systemVoice : found ? null : NOTES.away(chosen.label)
    return { supported: true, outputs: list, chosen: found ?? chosen, note }
  }

  // The same reason is logged once, not at every alert.
  let lastOutputNote: string | undefined
  const noteOutput = (note: string | undefined) => {
    if (note && note !== lastOutputNote) orca.log(note)
    lastOutputNote = note
  }

  /**
   * The player's target for the chosen sound output. Undefined is the system's output: nothing is chosen,
   * or the choice cannot be kept. An alert that plays on the usual output is better than one that is lost.
   */
  const targetOf = async (settings: Settings): Promise<string | undefined> => {
    // With nothing chosen, the outputs are not even listed.
    if (!(await chosenOutput())) return void noteOutput(undefined)
    const state = await outputState(settings)
    noteOutput(`sound output: ${state.note ?? state.chosen?.label}`)
    return state.note ? undefined : state.chosen?.name
  }

  /** Keeps the choice, tells the open panels, and speaks on the new output, so the person hears where alerts will play. */
  const chooseOutput = async (output: Output | null): Promise<OutputState> => {
    if (output) await orca.storage.set(OUTPUT_KEY, { name: output.name, label: output.label })
    else await orca.storage.delete(OUTPUT_KEY)
    const state = await outputState(await readSettings())
    orca.panels.post('output.changed', state)
    orca.log('say: Voice alerts play here')
    speaker.say('Voice alerts play here')
    return state
  }

  // The model that is downloaded now, or INSTALL. One of them runs at a time.
  let fetching: string | null = null
  // The last failed download of each model, so that a machine with no network does not ask at every alert.
  const failures = new Map<string, { reason: string; at: number; final: boolean }>()
  const stopping = new AbortController()
  const retryMs = options.downloadRetryMs ?? DOWNLOAD_RETRY_MS
  const downloads = (settings: Settings) => options.download !== undefined && settings.downloadVoices !== false
  // A person who chose the system voice needs no Piper.
  const installs = (settings: Settings) =>
    options.install !== undefined && settings.installPiper !== false && voiceName(settings) !== SYSTEM_VOICE

  // What the status bar shows now, so that a phrase changes it only when the state changed.
  // It is kept only once Orca took the update, so an update that failed is tried again.
  let shown: string | undefined
  // The missing player that was found last. While there is one, a failed phrase adds nothing to it.
  let noPlayer: string | null = null
  const applyStatus = async (settings: Settings) => {
    const muted = settings.muted === true
    // Muted comes first: the item is the mute switch, and nothing speaks to make the voice matter.
    const missing = muted ? null : missingModel(voiceName(settings))
    const model = missing ? modelName(voiceName(settings)) : null
    const installing = !muted && fetching === INSTALL
    const problem = muted || voiceName(settings) === SYSTEM_VOICE ? null : (options.playerProblem?.() ?? null)
    if (problem && problem !== noPlayer) orca.log(`sound player missing: ${problem}`)
    noPlayer = problem
    const downloading = model !== null && fetching === model
    const blocked = model && !downloading && downloads(settings) ? (options.downloadBlocked?.() ?? null) : null
    const failure = model && !downloading && !blocked && downloads(settings) ? failures.get(model) : undefined
    const installFailure = blocked && installs(settings) ? failures.get(INSTALL) : undefined
    const state = muted
      ? 'muted'
      : installing
        ? 'installing'
        : problem
          ? `player ${problem}`
          : !missing
          ? 'on'
          : downloading
            ? `downloading ${model}`
            : `missing ${missing} ${installFailure?.reason ?? blocked ?? failure?.reason ?? ''}`
    if (state === shown) return
    const tail = 'RUNBOOK.md has the download command. Press to mute.'
    await orca.host.call(
      'statusBar.update',
      installing
        ? {
            id: STATUS_ITEM,
            text: 'Piper installing',
            tone: 'neutral',
            tooltip: 'Voice Alerts: installing Piper, which takes a few minutes. The system voice speaks until it is there. Press to mute.'
          }
        : problem
        ? { id: STATUS_ITEM, text: 'Sound player missing', tone: 'warning', tooltip: `Voice Alerts: ${problem}. Press to mute.` }
        : downloading
        ? {
            id: STATUS_ITEM,
            text: 'Voice downloading',
            tone: 'neutral',
            tooltip: `Voice Alerts: downloading the chosen voice (${model}, about ${megabytes(model)} MB). The system voice speaks until it is there. Press to mute.`
          }
        : missing
          ? {
              id: STATUS_ITEM,
              text: 'Voice missing',
              tone: 'warning',
              tooltip: installFailure
                ? `Voice Alerts: Piper could not be installed: ${installFailure.reason}. The system voice speaks. RUNBOOK.md step 4 installs Piper by hand. Press to mute.`
                : blocked
                ? `Voice Alerts: ${blocked}, so the chosen voice (${missing}) cannot be downloaded. The system voice speaks. RUNBOOK.md step 4 installs Piper. Press to mute.`
                : failure
                ? `Voice Alerts: the chosen voice (${missing}) could not be downloaded: ${failure.reason}. The system voice speaks. ${tail}`
                : `Voice Alerts: the chosen voice (${missing}) is not downloaded on this machine, so the system voice speaks. ${tail}`
            }
          : {
              id: STATUS_ITEM,
              text: muted ? 'Voice muted' : 'Voice on',
              tone: muted ? 'warning' : 'neutral',
              tooltip: muted ? 'Voice Alerts: press to unmute' : 'Voice Alerts: press to mute and stop speaking'
            }
    )
    shown = state
  }

  // One update at a time: two that start together would both be sent, or could land in the wrong order.
  let showing: Promise<void> = Promise.resolve()
  const inTurn = (update: () => Promise<void>) => (showing = showing.catch(() => {}).then(update))
  const showStatus = (settings: Settings) => inTurn(() => applyStatus(settings))

  let reportedFailure = false

  // The blocker that was logged last, so that it is said once and not at every sentence.
  let loggedBlock: string | null = null

  const waits = (key: string) => {
    const failure = failures.get(key)
    return failure !== undefined && (failure.final || Date.now() - failure.at < retryMs)
  }

  /** The voice to download next: the chosen one first, then the rest of the list. */
  const nextVoice = (settings: Settings): string | undefined =>
    [voiceName(settings), ...(options.voices ?? [])].find(
      (name) => name !== SYSTEM_VOICE && missingModel(name) !== null && !waits(modelName(name))
    )

  /** Runs one install or download in the background, then looks for the next thing that is missing. */
  const inBackground = (key: string, what: string, done: string, work: () => Promise<void>): void => {
    fetching = key
    orca.log(what)
    void work()
      .then(
        () => {
          failures.delete(key)
          orca.log(done)
        },
        (error) => {
          const reason = error instanceof Error ? error.message : String(error)
          failures.set(key, { reason, at: Date.now(), final: error instanceof DownloadError && error.final })
          if (!stopping.signal.aborted) orca.log(`${key === INSTALL ? 'Piper install' : 'voice download'} failed: ${key === INSTALL ? '' : `${key}: `}${reason}`)
        }
      )
      .then(async () => {
        fetching = null
        if (stopping.signal.aborted) return
        const now = await readSettings()
        // The person can have chosen another voice, and more can be missing.
        fetchMissing(now)
        if (!reportedFailure) await showStatus(now)
      })
      .catch(() => {})
  }

  /**
   * Starts the install of Piper, or the download of a voice, when this machine lacks it, and returns at once.
   * Mute does not stop it: the voice is then there when the person unmutes.
   */
  const fetchMissing = (settings: Settings): void => {
    if (fetching || stopping.signal.aborted) return
    // Not kept as a failure: the next sentence or setting change asks again, with no wait.
    const blocked = options.downloadBlocked?.() ?? null
    if (blocked && installs(settings)) {
      const { install } = options
      if (!waits(INSTALL)) inBackground(INSTALL, 'installing Piper', 'Piper installed', () => install!(stopping.signal))
      return
    }
    const { download } = options
    if (!download || !downloads(settings)) return
    const name = nextVoice(settings)
    if (name === undefined) return
    const model = modelName(name)
    if (blocked && blocked !== loggedBlock) orca.log(`cannot download the voice ${model}: ${blocked}`)
    loggedBlock = blocked
    if (blocked) return
    inBackground(model, `downloading the voice ${model}`, `voice downloaded: ${model}`, () => download(model, stopping.signal))
  }
  const speaker = createSpeaker({
    runner,
    voice: async () => {
      const settings = await readSettings()
      const name = voiceName(settings)
      const missing = missingModel(name)
      fetchMissing(settings)
      // Every time, unlike the Piper failure it causes: this line names the fix, and alerts are few.
      if (missing) orca.log(`voice missing: ${missing} is ${fetching === modelName(name) ? 'being downloaded' : 'not downloaded on this machine'}, so the system voice speaks`)
      // Voice failed stays until mute and unmute clear it. A status bar that fails must not cost the phrase.
      if (!reportedFailure) await showStatus(settings).catch(() => {})
      return { rate: Number(settings.rate ?? 0), volume: Number(settings.volume ?? 100), name, device: await targetOf(settings) }
    },
    onError: (error) => {
      // Alerts someone relies on must not fail silently: say so once on screen, then only log.
      orca.log(`speech failed: ${error.message}`)
      // The status bar already names the missing player, which is the reason and has the fix.
      if (reportedFailure || noPlayer) return
      reportedFailure = true
      void inTurn(async () => {
        await orca.host.call('statusBar.update', { id: STATUS_ITEM, text: 'Voice failed', tone: 'danger', tooltip: error.message })
        shown = 'failed'
      }).catch(() => {})
    }
  })

  // The person can choose another voice in Settings, or one that is not on this machine.
  // The status bar shows that at once, and does not wait for the next alert.
  const watching = orca.settings.onDidChange(() => {
    void readSettings()
      .then((settings) => {
        fetchMissing(settings)
        if (!reportedFailure) return showStatus(settings)
      })
      .catch(() => {})
  })

  const hostName = hostLabel(options.hostName ?? hostname())
  // The person can give this machine a name that is easier to hear than its host name,
  // and can go back to the host name without a loss of the alias.
  const localName = async () => {
    const settings = await readSettings().catch(() => null)
    if (!settings || settings.machineName === 'hostname') return hostName
    return aliasLabel(settings.computerAlias) ?? hostName
  }

  const workspaceOf = async (event: AgentStatusEvent): Promise<Workspace> => {
    const localHost = await localName()
    if (!event.workspaceId) return { name: null, host: localHost, remote: false }
    // Some live workspaces are missing from the list, and a failed lookup should not cost the name.
    const rows = (await orca.host.call('workspace.list', {}).catch(() => null))?.workspaces ?? []
    // A worktree's row carries the list id, and its name there is its branch: only its host is taken from that row.
    const hostId = rows.find((row) => row.id === event.workspaceListId || row.id === event.workspaceId)?.hostId
    const remote = typeof hostId === 'string' && hostId !== 'local'
    return {
      name: rows.find((row) => row.id === event.workspaceId)?.name ?? nameFromId(event.workspaceId),
      // Orca gives plugins the id of a remote host, but not its name. The alias is for this machine only.
      host: remote ? 'another machine' : localHost,
      remote
    }
  }

  // Orca's own list names the agent kind and a dispatched task, and has them before its status store does.
  const listedAgent = async (event: AgentStatusEvent) => {
    if (!event.terminalId && !event.sessionId) return null
    // Before host API 1.10 the call takes no workspace and lists the focused one only.
    const named = event.workspaceId && (orca.api.major > 1 || orca.api.minor >= 10)
    const { agents } = await orca.host.call('agents.list', named ? { workspaceId: event.workspaceId! } : undefined)
    const row =
      agents.find((agent) => event.terminalId && agent.terminalId === event.terminalId) ??
      agents.find((agent) => event.sessionId && agent.sessionId === event.sessionId)
    return row ? { agentType: row.agent ?? undefined, task: row.task?.title } : null
  }

  let reportedDbError = false
  const onDbError = (error: Error) => {
    // Once is enough to show Orca changed its database; every alert would flood the log.
    if (!reportedDbError) orca.log(`could not read Orca's status database, so alerts leave out What and can leave out the agent type: ${error.message}`)
    reportedDbError = true
  }

  const describer = createDescriber({
    readDetails: options.readDetails ?? ((paneKey) => readStatusFile(paneKey, { onError: onDbError })),
    listedAgent,
    turnRecord: options.turnRecord ?? readTurnRecord,
    workspace: workspaceOf,
    retryMs: options.retryMs,
    log: (message) => orca.log(message),
    settings: async () => {
      const settings = await readSettings()
      return {
        time: settings.speakTime !== false,
        agentType: settings.speakAgentType !== false,
        title: settings.speakTitle !== false,
        what: settings.speakWhat !== false,
        host: settings.speakHost !== false,
        remote: settings.announceRemote === true
      }
    }
  })

  const alerts = createAlerts({
    say: (text) => {
      orca.log(`say: ${text}`)
      speaker.say(text)
    },
    enabled: async (kind: AlertKind) => {
      const settings = await readSettings()
      return settings.muted !== true && settings[kind] !== false
    },
    describe: (kind, event) => describer.describe(kind, event),
    graceMs: options.graceMs,
    settleMs: options.settleMs
  })

  orca.events.on('agent.status.changed', (event) => {
    orca.log(`status ${event.paneKey} ${event.state} main=${event.mainAgent?.state ?? '-'} outcome=${event.mainAgent?.outcome ?? '-'} ws=${event.workspaceId ?? 'null'} title=${event.title ?? '-'}`)
    // nameFromId only, so noting a title never costs a host call per event.
    describer.note(event as AgentStatusEvent, event.workspaceId ? nameFromId(event.workspaceId) : null)
    alerts.handle(event as AgentStatusEvent, (error) => orca.log(`alert failed: ${String(error)}`))
  })

  orca.commands.register('voice-alerts.toggle-mute', async () => {
    const muted = (await readSettings()).muted !== true
    await orca.host.call('settings.set', { key: 'muted', value: muted })
    if (muted) speaker.stop()
    reportedFailure = false
    await showStatus({ ...(await readSettings()), muted })
    return muted ? 'Voice alerts muted' : 'Voice alerts on'
  })

  orca.commands.register('voice-alerts.test', () => {
    // Logged like alerts, so an installed copy, which `orca plugin dev emit` cannot reach, can be checked.
    orca.log('say: Voice alerts are working')
    speaker.say('Voice alerts are working')
    return 'Saying a test phrase'
  })

  orca.commands.register('voice-alerts.next-output', async () => {
    const before = await outputState(await readSettings())
    if (!before.supported) return 'Voice Alerts can choose a sound output on Linux only'
    if (!before.outputs.length) return before.note === NOTES.list ? 'Voice Alerts could not list the sound outputs of this machine' : 'This machine has no sound output to choose'
    const next = nextOutput(before.outputs, before.chosen)
    await chooseOutput(next)
    return `Voice alerts play on ${next ? next.label : "the system's sound output"}`
  })

  // The panel asks each time it is shown, so its list has the outputs that the machine has at that moment.
  orca.panels.handle('output.get', async () => outputState(await readSettings()))

  orca.panels.handle('output.choose', async ({ name }) => {
    if (name === null) return chooseOutput(null)
    // Only an output that the machine has now can be chosen, so the stored name is always PipeWire's own.
    const state = await outputState(await readSettings())
    const output = state.outputs.find((entry) => entry.name === name)
    return output ? chooseOutput(output) : state
  })

  orca.panels.handle('voice.test', () => {
    orca.log('say: Voice alerts are working')
    speaker.say('Voice alerts are working')
    return { ok: true as const }
  })

  void readSettings()
    .then((settings) => {
      fetchMissing(settings)
      return showStatus(settings)
    })
    .catch((error) => orca.log(`could not read settings: ${String(error)}`))

  return () => {
    stopping.abort()
    watching.dispose()
    alerts.dispose()
    speaker.stop()
  }
}

let stop: (() => void) | undefined

export default function activate(orca: OrcaWorkerApi): void {
  const removed = removeStaleWavs()
  if (removed) orca.log(`removed ${removed} leftover speech file(s)`)
  const parts = removeStaleParts(VOICES_DIR)
  if (parts) orca.log(`removed ${parts} leftover download file(s)`)
  let warned = false
  const { primary, backup } = runnersFor(process.platform)
  const runner = withFallback(primary, backup, (error) => {
    // Every time would flood the log if Piper is simply not installed.
    if (!warned) orca.log(`Piper failed, using the system voice: ${error.message}`)
    warned = true
  })
  stop = start(orca, runner, {
    download: createDownloader(VOICES_DIR, PIPER_BIN),
    downloadBlocked: () => downloadBlocker(PIPER_BIN),
    install: (signal) => installPiper(PIPER_HOME, signal),
    voices: Object.keys(PIPER_VOICES),
    playerProblem
  })
}

export function deactivate(): void {
  stop?.()
}
