// Orca transpiles this file when it loads: no build step.
import type { OrcaWorkerApi } from 'orca/worker'
import { createAlerts, nameFromId, type AlertKind, type AgentStatusEvent } from './alerts'
import { readDetails as readStatusFile, type AgentDetails } from './details'
import { createDescriber } from './describe'
import { createSpeaker, removeStaleWavs, runnersFor, withFallback, type SpeechRunner } from './speaker'

type StartOptions = {
  readDetails?: (paneKey: string) => Promise<AgentDetails | null>
  graceMs?: number
  settleMs?: number
  retryMs?: number
}

const STATUS_ITEM = 'status'

export function start(orca: OrcaWorkerApi, runner: SpeechRunner, options: StartOptions = {}) {
  const readSettings = async () => (await orca.host.call('settings.get')).settings

  const showMuted = (muted: boolean) =>
    orca.host.call('statusBar.update', {
      id: STATUS_ITEM,
      text: muted ? 'Voice muted' : 'Voice on',
      tone: muted ? 'warning' : 'neutral',
      tooltip: muted ? 'Voice Alerts: press to unmute' : 'Voice Alerts: press to mute and stop speaking'
    })

  let reportedFailure = false
  const speaker = createSpeaker({
    runner,
    voice: async () => {
      const settings = await readSettings()
      return { rate: Number(settings.rate ?? 0), volume: Number(settings.volume ?? 100) }
    },
    onError: (error) => {
      // Alerts someone relies on must not fail silently: say so once on screen, then only log.
      orca.log(`speech failed: ${error.message}`)
      if (reportedFailure) return
      reportedFailure = true
      void orca.host
        .call('statusBar.update', { id: STATUS_ITEM, text: 'Voice failed', tone: 'danger', tooltip: error.message })
        .catch(() => {})
    }
  })

  const workspaceName = async (workspaceId: string | null) => {
    if (!workspaceId) return null
    // Some live workspaces are missing from the list, and a failed lookup should not cost the name.
    const listed = await orca.host.call('workspace.list', {}).catch(() => null)
    return listed?.workspaces.find((workspace) => workspace.id === workspaceId)?.name ?? nameFromId(workspaceId)
  }

  let reportedDbError = false
  const onDbError = (error: Error) => {
    // Once is enough to show Orca changed its database; every alert would flood the log.
    if (!reportedDbError) orca.log(`could not read Orca's status database, so alerts leave out the agent type and What: ${error.message}`)
    reportedDbError = true
  }

  const describer = createDescriber({
    readDetails: options.readDetails ?? ((paneKey) => readStatusFile(paneKey, { onError: onDbError })),
    workspaceName,
    retryMs: options.retryMs,
    log: (message) => orca.log(message),
    settings: async () => {
      const settings = await readSettings()
      return {
        time: settings.speakTime !== false,
        agentType: settings.speakAgentType !== false,
        title: settings.speakTitle !== false,
        what: settings.speakWhat !== false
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
    await showMuted(muted)
    return muted ? 'Voice alerts muted' : 'Voice alerts on'
  })

  orca.commands.register('voice-alerts.test', () => {
    // Logged like alerts, so an installed copy, which `orca plugin dev emit` cannot reach, can be checked.
    orca.log('say: Voice alerts are working')
    speaker.say('Voice alerts are working')
    return 'Saying a test phrase'
  })

  void readSettings()
    .then((settings) => showMuted(settings.muted === true))
    .catch((error) => orca.log(`could not read settings: ${String(error)}`))

  return () => {
    alerts.dispose()
    speaker.stop()
  }
}

let stop: (() => void) | undefined

export default function activate(orca: OrcaWorkerApi): void {
  const removed = removeStaleWavs()
  if (removed) orca.log(`removed ${removed} leftover speech file(s)`)
  let warned = false
  const { primary, backup } = runnersFor(process.platform)
  const runner = withFallback(primary, backup, (error) => {
    // Every time would flood the log if Piper is simply not installed.
    if (!warned) orca.log(`Piper failed, using the system voice: ${error.message}`)
    warned = true
  })
  stop = start(orca, runner)
}

export function deactivate(): void {
  stop?.()
}
