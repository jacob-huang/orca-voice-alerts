import { assert, mockHost, mountWorker, test } from 'orca/testing'
import { start } from './worker'
import type { SpeechRunner, Voice } from './speaker'

const capabilities = ['agent:read', 'workspace:read', 'settings:own', 'storage:own']
// Every command in the manifest: the worker registers them all.
const COMMANDS = ['voice-alerts.toggle-mute', 'voice-alerts.test', 'voice-alerts.next-output']

type Listed = { terminalId: string | null; title: string | null; agent: string | null; state: 'working' | 'done'; stateStartedAt: number; sessionId?: string | null; task?: { title: string } | null }

function mountWith(runner: SpeechRunner, settings: Record<string, boolean | number | string>, options: Parameters<typeof start>[2] = {}, agents: Listed[] = [], storage: Record<string, { name: string; label: string }> = {}) {
  const host = mockHost({ capabilities, settings, storage, results: { 'workspace.list': { workspaces: [], truncated: false }, 'agents.list': { agents } } })
  // Goes through start() so the tests never run the real spd-say.
  const module = { default: (orca: Parameters<typeof start>[0]) => void start(orca, runner, { hostName: 'devbox1.local', turnRecord: async () => null, missingModel: () => null, ...options }) }
  return mountWorker(module, {
    host,
    events: ['agent.status.changed'],
    commands: COMMANDS
  }).then((worker) => ({ worker, host }))
}

const silent = (): SpeechRunner & { cancels: number; said: string[]; voices: Voice[] } => {
  const runner = {
    cancels: 0,
    said: [] as string[],
    voices: [] as Voice[],
    speak(text: string, voice: Voice, done: (error: Error | null) => void) {
      runner.said.push(text)
      runner.voices.push(voice)
      done(null)
      return { cancel: () => {} }
    },
    cancelAll() {
      runner.cancels += 1
    }
  }
  return runner
}

test('muting flips the setting and stops speech; unmuting flips it back', async () => {
  const runner = silent()
  const { worker, host } = await mountWith(runner, { muted: false })
  assert.equal(await worker.command('voice-alerts.toggle-mute'), 'Voice alerts muted')
  assert.equal(host.data().settings.muted, true)
  assert.equal(runner.cancels, 1)
  assert.equal(await worker.command('voice-alerts.toggle-mute'), 'Voice alerts on')
  assert.equal(host.data().settings.muted, false)
  assert.deepEqual(worker.refusals, [])
})

test('the test command speaks', async () => {
  const runner = silent()
  const { worker } = await mountWith(runner, {})
  await worker.command('voice-alerts.test')
  await new Promise((resolve) => setTimeout(resolve, 5))
  assert.deepEqual(runner.said, ['Voice alerts are working'])
  assert.ok(worker.logs.includes('say: Voice alerts are working'))
})

test('the rate, volume and voice settings reach the voice, with normal volume and no name by default', async () => {
  const runner = silent()
  const { worker } = await mountWith(runner, { rate: 20, volume: 30, voice: 'amy' })
  await worker.command('voice-alerts.test')
  const plain = silent()
  const second = await mountWith(plain, {})
  await second.worker.command('voice-alerts.test')
  await new Promise((resolve) => setTimeout(resolve, 5))
  assert.deepEqual(runner.voices, [{ rate: 20, volume: 30, name: 'amy', device: undefined }])
  assert.deepEqual(plain.voices, [{ rate: 0, volume: 100, name: undefined, device: undefined }])
})

test('a real event produces the full sentence through the worker', async () => {
  const runner = silent()
  const at = new Date(2026, 10, 6, 14, 41).getTime()
  const { worker } = await mountWith(runner, {}, {
    graceMs: 0,
    settleMs: 1,
    readDetails: async () => ({ state: 'done', receivedAt: at, agentType: 'codex', lastMessage: 'Fixed the login bug.', interrupted: false, sessionBoundary: false })
  })
  const event = { workspaceId: 'r::/home/me/orca', paneKey: 'p1', receivedAt: at, title: 'Login work' }
  await worker.emit('agent.status.changed', { ...event, state: 'working' })
  await worker.emit('agent.status.changed', { ...event, state: 'done' })
  await new Promise((resolve) => setTimeout(resolve, 30))
  assert.equal(runner.said.length, 1)
  assert.match(runner.said[0], /^2:41\sPM\. Codex agent in orca on devbox1 completed\. Task: Login work\. Done: Fixed the login bug\.$/)
  assert.deepEqual(worker.refusals, [])
})

test("the agent's row in Orca's list gives the agent type and the dispatched task", async () => {
  const runner = silent()
  const at = new Date(2026, 10, 6, 14, 41).getTime()
  const row = { title: 'x', state: 'done' as const, stateStartedAt: at }
  const agents: Listed[] = [
    { ...row, terminalId: 'term_other', agent: 'codex', sessionId: 's-other', task: { title: 'Another task' } },
    { ...row, terminalId: 'term_1', agent: 'claude', sessionId: 's1', task: { title: 'Fix the login bug' } }
  ]
  // No status store entry: the first turn of a new pane.
  const { worker } = await mountWith(runner, {}, { graceMs: 0, settleMs: 1, retryMs: 1, readDetails: async () => null }, agents)
  const event = { workspaceId: 'r::/home/me/orca', paneKey: 'p1', receivedAt: at, title: 'worker-task_0bc86ce1018e' }
  await worker.emit('agent.status.changed', { ...event, terminalId: 'term_1', state: 'working' })
  await worker.emit('agent.status.changed', { ...event, terminalId: 'term_1', state: 'done' })
  // Without a terminal id, the session finds the row.
  await worker.emit('agent.status.changed', { ...event, paneKey: 'p2', sessionId: 's1', state: 'working' })
  await worker.emit('agent.status.changed', { ...event, paneKey: 'p2', sessionId: 's1', state: 'done' })
  // With neither, no row is taken on a guess.
  await worker.emit('agent.status.changed', { ...event, paneKey: 'p3', state: 'working' })
  await worker.emit('agent.status.changed', { ...event, paneKey: 'p3', state: 'done' })
  await new Promise((resolve) => setTimeout(resolve, 60))
  const said = runner.said.map((text) => text.replace(/^2:41\sPM\. /, ''))
  assert.deepEqual(said, [
    'Claude agent in orca on devbox1 completed. Task: Fix the login bug.',
    'Claude agent in orca on devbox1 completed. Task: Fix the login bug.',
    'An agent in orca on devbox1 completed. Task: worker 1018e.'
  ])
  assert.deepEqual(worker.refusals, [])
})

const SESSION = '0bc86ce1-018e-4a04-b22c-4e7fbde88bcb'

test('a main agent that stops while its sub-agents run is partly done, then completed', async () => {
  const runner = silent()
  const at = new Date(2026, 10, 6, 14, 41).getTime()
  let running = 2
  const { worker } = await mountWith(
    runner,
    {},
    {
      graceMs: 0,
      settleMs: 1,
      retryMs: 1,
      readDetails: async () => null,
      turnRecord: async (sessionId) => (sessionId === SESSION ? { lastMessage: running ? 'Drafted the brief.' : 'Merged all three sections.', running: running || undefined } : null)
    },
    [{ terminalId: 'term_1', title: 'x', agent: 'claude', state: 'working', stateStartedAt: at, sessionId: SESSION }]
  )
  const event = { workspaceId: 'r::/home/me/orca', paneKey: 'p1', terminalId: 'term_1', sessionId: SESSION, receivedAt: at, title: 'CEO brief' }
  await worker.emit('agent.status.changed', { ...event, state: 'working', mainAgent: { state: 'working', stateStartedAt: at } })
  await worker.emit('agent.status.changed', { ...event, state: 'working', mainAgent: { state: 'done', stateStartedAt: at } })
  await new Promise((resolve) => setTimeout(resolve, 40))
  running = 0
  await worker.emit('agent.status.changed', { ...event, state: 'done', mainAgent: { state: 'done', stateStartedAt: at } })
  await new Promise((resolve) => setTimeout(resolve, 40))
  assert.deepEqual(runner.said.map((text) => text.replace(/^2:41\sPM\. /, '')), [
    'Claude agent in orca on devbox1 is partly done. Task: CEO brief. Done: Drafted the brief. Still in progress: 2 sub-agents.',
    'Claude agent in orca on devbox1 completed. Task: CEO brief. Done: Merged all three sections.'
  ])
  assert.deepEqual(worker.refusals, [])
})

test('each machine speaks for itself unless the setting says to speak for others', async () => {
  const at = new Date(2026, 10, 6, 14, 41).getTime()
  const workspaces = [{ id: 'list-1', kind: 'worktree' as const, name: 'main', path: '/srv/orca', branch: 'main', hostId: 'ssh:ssh-1-abc' }]
  const run = async (settings: Record<string, boolean>) => {
    const runner = silent()
    const host = mockHost({ capabilities, settings, results: { 'workspace.list': { workspaces, truncated: false }, 'agents.list': { agents: [] } } })
    const module = { default: (orca: Parameters<typeof start>[0]) => void start(orca, runner, { graceMs: 0, settleMs: 1, retryMs: 1, hostName: 'devbox1', readDetails: async () => null, turnRecord: async () => null, missingModel: () => null }) }
    const worker = await mountWorker(module, { host, events: ['agent.status.changed'], commands: COMMANDS })
    const event = { workspaceId: 'r::/srv/orca', workspaceListId: 'list-1', paneKey: 'p1', receivedAt: at, title: 'Login work' }
    await worker.emit('agent.status.changed', { ...event, state: 'working' })
    await worker.emit('agent.status.changed', { ...event, state: 'done' })
    await new Promise((resolve) => setTimeout(resolve, 40))
    return runner.said.map((text) => text.replace(/^2:41\sPM\. /, ''))
  }
  assert.deepEqual(await run({}), [])
  // The workspace is named from its id: its row in the list has the branch as its name.
  assert.deepEqual(await run({ announceRemote: true }), ['An agent in orca on another machine completed. Task: Login work.'])
  assert.deepEqual(await run({ announceRemote: true, speakHost: false }), ['An agent in orca completed. Task: Login work.'])
})

test('a computer alias is said in place of the host name, for this machine only', async () => {
  const at = new Date(2026, 10, 6, 14, 41).getTime()
  const run = async (settings: Record<string, boolean | number | string>, hostId?: string) => {
    const runner = silent()
    const workspaces = hostId ? [{ id: 'list-1', kind: 'worktree' as const, name: 'main', path: '/srv/orca', branch: 'main', hostId }] : []
    const host = mockHost({ capabilities, settings, results: { 'workspace.list': { workspaces, truncated: false }, 'agents.list': { agents: [] } } })
    const module = { default: (orca: Parameters<typeof start>[0]) => void start(orca, runner, { graceMs: 0, settleMs: 1, retryMs: 1, hostName: 'devbox1', readDetails: async () => null, turnRecord: async () => null, missingModel: () => null }) }
    const worker = await mountWorker(module, { host, events: ['agent.status.changed'], commands: COMMANDS })
    const event = { workspaceId: 'r::/srv/orca', workspaceListId: 'list-1', paneKey: 'p1', receivedAt: at, title: 'Login work' }
    await worker.emit('agent.status.changed', { ...event, state: 'working' })
    await worker.emit('agent.status.changed', { ...event, state: 'done' })
    await new Promise((resolve) => setTimeout(resolve, 40))
    return runner.said.map((text) => text.replace(/^2:41\sPM\. /, ''))
  }
  assert.deepEqual(await run({ computerAlias: ' Office  desktop ' }), ['An agent in orca on Office desktop completed. Task: Login work.'])
  // An empty alias, and one with nothing to say, leave the host name.
  assert.deepEqual(await run({ computerAlias: '' }), ['An agent in orca on devbox1 completed. Task: Login work.'])
  assert.deepEqual(await run({ computerAlias: '...' }), ['An agent in orca on devbox1 completed. Task: Login work.'])
  // The person can keep the alias and still hear the host name.
  assert.deepEqual(await run({ computerAlias: 'Office desktop', machineName: 'hostname' }), ['An agent in orca on devbox1 completed. Task: Login work.'])
  assert.deepEqual(await run({ computerAlias: 'Office desktop', machineName: 'alias' }), ['An agent in orca on Office desktop completed. Task: Login work.'])
  assert.deepEqual(await run({ machineName: 'alias' }), ['An agent in orca on devbox1 completed. Task: Login work.'])
  // The switch for the Host part still decides if a machine is named at all.
  assert.deepEqual(await run({ computerAlias: 'Office desktop', speakHost: false }), ['An agent in orca completed. Task: Login work.'])
  // The alias is this machine's name, so a workspace on a different machine does not get it.
  assert.deepEqual(await run({ computerAlias: 'Office desktop', announceRemote: true }, 'ssh:ssh-1-abc'), ['An agent in orca on another machine completed. Task: Login work.'])
  assert.deepEqual(await run({ computerAlias: 'Office desktop' }, 'local'), ['An agent in orca on Office desktop completed. Task: Login work.'])
})

test('with partly done turned off, the plugin stays silent until the agent completes', async () => {
  const runner = silent()
  const at = new Date(2026, 10, 6, 14, 41).getTime()
  const { worker } = await mountWith(runner, { partlyDone: false }, { graceMs: 0, settleMs: 1, retryMs: 1, readDetails: async () => null })
  const event = { workspaceId: 'r::/home/me/orca', paneKey: 'p1', receivedAt: at, title: 'CEO brief' }
  await worker.emit('agent.status.changed', { ...event, state: 'working', mainAgent: { state: 'working', stateStartedAt: at } })
  await worker.emit('agent.status.changed', { ...event, state: 'working', mainAgent: { state: 'done', stateStartedAt: at } })
  await new Promise((resolve) => setTimeout(resolve, 40))
  assert.deepEqual(runner.said, [])
  await worker.emit('agent.status.changed', { ...event, state: 'done', mainAgent: { state: 'done', stateStartedAt: at } })
  await new Promise((resolve) => setTimeout(resolve, 40))
  assert.deepEqual(runner.said.map((text) => text.replace(/^2:41\sPM\. /, '')), ['An agent in orca on devbox1 completed. Task: CEO brief.'])
})

test('a chosen voice that is not downloaded shows Voice missing, until it is there', async () => {
  const runner = silent()
  let missing: string | null = 'en_GB-cori-high.onnx'
  const { worker, host } = await mountWith(runner, { voice: 'cori' }, { missingModel: () => missing })
  const settle = () => new Promise((resolve) => setTimeout(resolve, 5))
  const shown = () => host.callsOf('statusBar.update').map((call: { text: string }) => call.text)
  await settle()
  assert.deepEqual(shown(), ['Voice missing'])
  assert.ok(host.callsOf('statusBar.update')[0].tooltip.includes('en_GB-cori-high.onnx'))

  // The phrase is still spoken, the log names the file each time, and the status bar is not sent again.
  await worker.command('voice-alerts.test')
  await settle()
  await worker.command('voice-alerts.test')
  await settle()
  assert.equal(runner.said.length, 2)
  assert.equal(worker.logs.filter((line: string) => line.startsWith('voice missing: en_GB-cori-high.onnx')).length, 2)
  assert.deepEqual(shown(), ['Voice missing'])

  // Muting shows the mute, and unmuting brings the warning back.
  await worker.command('voice-alerts.toggle-mute')
  await worker.command('voice-alerts.toggle-mute')
  assert.deepEqual(shown(), ['Voice missing', 'Voice muted', 'Voice missing'])

  missing = null
  await worker.command('voice-alerts.test')
  await settle()
  assert.deepEqual(shown(), ['Voice missing', 'Voice muted', 'Voice missing', 'Voice on'])
})

/** Stands in for the download: each one waits until the test ends it. */
const downloads = () => {
  const started: { model: string; signal: AbortSignal; ok: () => void; fail: (error: Error) => void }[] = []
  const download = (model: string, signal: AbortSignal) =>
    new Promise<void>((resolve, reject) => void started.push({ model, signal, ok: resolve, fail: reject }))
  return { started, download }
}

test('a chosen voice that this machine lacks is downloaded, and the status bar shows it until the voice is there', async () => {
  const runner = silent()
  let missing: string | null = 'en_US-mei-high.onnx'
  const { started, download } = downloads()
  const { worker, host } = await mountWith(runner, { voice: 'mei' }, { missingModel: () => missing, download })
  const settle = () => new Promise((resolve) => setTimeout(resolve, 5))
  const shown = () => host.callsOf('statusBar.update').map((call: { text: string }) => call.text)
  await settle()
  assert.deepEqual(started.map((entry) => entry.model), ['en_US-mei-high'])
  assert.deepEqual(shown(), ['Voice downloading'])
  assert.match(host.callsOf('statusBar.update')[0].tooltip, /en_US-mei-high, about 129 MB/)
  assert.ok(worker.logs.includes('downloading the voice en_US-mei-high'))

  // An alert during the download is still spoken, and starts no second download.
  await worker.command('voice-alerts.test')
  await settle()
  assert.equal(runner.said.length, 1)
  assert.ok(worker.logs.includes('voice missing: en_US-mei-high.onnx is being downloaded, so the system voice speaks'))
  assert.equal(started.length, 1)

  missing = null
  started[0].ok()
  await settle()
  assert.ok(worker.logs.includes('voice downloaded: en_US-mei-high'))
  assert.deepEqual(shown(), ['Voice downloading', 'Voice on'])
  assert.deepEqual(worker.refusals, [])
})

test('a download that failed shows Voice missing with the reason, and is tried again after the wait; a final failure is not', async () => {
  const { DownloadError } = await import('./download')
  const runner = silent()
  const { started, download } = downloads()
  const { worker, host } = await mountWith(runner, { voice: 'cori' }, { missingModel: () => 'en_GB-cori-high.onnx', download, downloadRetryMs: 40 })
  const settle = (ms = 5) => new Promise((resolve) => setTimeout(resolve, ms))
  const shown = () => host.callsOf('statusBar.update').map((call: { text: string }) => call.text)
  await settle()
  started[0].fail(new DownloadError('the server answered 503'))
  await settle()
  assert.deepEqual(shown(), ['Voice downloading', 'Voice missing'])
  assert.match(host.callsOf('statusBar.update')[1].tooltip, /could not be downloaded: the server answered 503/)
  assert.ok(worker.logs.includes('voice download failed: en_GB-cori-high: the server answered 503'))

  // Before the wait is over, an alert does not ask again.
  await worker.command('voice-alerts.test')
  await settle()
  assert.equal(started.length, 1)
  await settle(50)
  await worker.command('voice-alerts.test')
  await settle()
  assert.equal(started.length, 2)
  assert.deepEqual(shown(), ['Voice downloading', 'Voice missing', 'Voice downloading'])

  // A file that is not the checked one is the same at each try.
  started[1].fail(new DownloadError('en_GB-cori-high.onnx is not the checked file, so it is not kept', true))
  await settle(50)
  await worker.command('voice-alerts.test')
  await settle()
  assert.equal(started.length, 2)
  assert.equal(runner.said.length, 3)
  assert.deepEqual(shown(), ['Voice downloading', 'Voice missing', 'Voice downloading', 'Voice missing'])
})

test('without Piper nothing is downloaded, and the voice is downloaded at the first sentence after Piper is installed', async () => {
  let blocked: string | null = 'Piper is not installed on this machine'
  const { started, download } = downloads()
  const runner = silent()
  // A long wait: a missing Piper must not count as a failed download.
  const { worker, host } = await mountWith(runner, { voice: 'mei' }, { missingModel: () => 'en_US-mei-high.onnx', download, downloadBlocked: () => blocked, downloadRetryMs: 60_000 })
  await settle()
  await worker.command('voice-alerts.test')
  await settle()
  assert.equal(started.length, 0)
  const tooltip = host.callsOf('statusBar.update')[0].tooltip
  assert.match(tooltip, /Piper is not installed on this machine/)
  assert.match(tooltip, /RUNBOOK\.md step 4/)
  // Said once, not at every sentence.
  assert.equal(worker.logs.filter((line: string) => line === 'cannot download the voice en_US-mei-high: Piper is not installed on this machine').length, 1)

  blocked = null
  await worker.command('voice-alerts.test')
  await settle()
  assert.deepEqual(started.map((entry) => entry.model), ['en_US-mei-high'])
  assert.deepEqual(host.callsOf('statusBar.update').map((call) => call.text), ['Voice missing', 'Voice downloading'])
})

test('without Piper, Piper is installed, then the chosen voice is downloaded, then the other voices', async () => {
  let blocked: string | null = 'Piper is not installed on this machine'
  const installs: { ok: () => void; fail: (error: Error) => void }[] = []
  const install = () => new Promise<void>((resolve, reject) => void installs.push({ ok: resolve, fail: reject }))
  const { started, download } = downloads()
  const there = new Set<string>()
  const { worker, host } = await mountWith(silent(), { voice: 'mei' }, {
    missingModel: (name) => (there.has(name ?? 'ryan') ? null : `${name}.onnx`),
    download,
    install,
    voices: ['ryan', 'mei'],
    downloadBlocked: () => blocked
  })
  await settle()
  assert.equal(installs.length, 1)
  assert.equal(started.length, 0)
  blocked = null
  installs[0].ok()
  await settle()
  there.add('mei')
  started[0].ok()
  await settle()
  there.add('ryan')
  started[1].ok()
  await settle()
  assert.deepEqual(started.map((entry) => entry.model), ['en_US-mei-high', 'en_US-ryan-high'])
  // The other voices are no reason to say that the chosen one is not there.
  assert.deepEqual(host.callsOf('statusBar.update').map((call) => call.text), ['Piper installing', 'Voice downloading', 'Voice on'])
  assert.ok(worker.logs.includes('Piper installed'))
})

test('a failed install shows why; nothing is installed with the setting off or for the system voice', async () => {
  const blocked = () => 'Piper is not installed on this machine'
  let tries = 0
  const install = async () => {
    tries += 1
    throw new Error('Python 3 is not installed on this machine')
  }
  const options = { missingModel: (name: string | undefined) => (name === 'system' ? null : 'x.onnx'), download: downloads().download, downloadBlocked: blocked, install }
  const failed = await mountWith(silent(), { voice: 'mei' }, options)
  await settle()
  await failed.worker.command('voice-alerts.test')
  await settle()
  // Tried once: the next try waits.
  assert.equal(tries, 1)
  assert.match(failed.host.callsOf('statusBar.update').at(-1)!.tooltip, /could not be installed: Python 3 is not installed/)

  await mountWith(silent(), { voice: 'mei', installPiper: false }, options)
  await mountWith(silent(), { voice: 'system' }, options)
  await settle()
  assert.equal(tries, 1)
})

test('a missing sound player shows in the status bar with the fix, and a failed phrase does not hide it', async () => {
  let problem: string | null = 'pw-play is not installed. Run: sudo apt install pipewire-bin'
  const failing: SpeechRunner = { speak: (_text, _voice, done) => (done(new Error('no player')), { cancel() {} }), cancelAll() {} }
  const { worker, host } = await mountWith(failing, {}, { playerProblem: () => problem })
  await settle()
  await worker.command('voice-alerts.test')
  await settle()
  assert.deepEqual(host.callsOf('statusBar.update').map((call) => call.text), ['Sound player missing'])
  assert.match(host.callsOf('statusBar.update')[0].tooltip, /sudo apt install pipewire-bin/)
  assert.equal(worker.logs.filter((line: string) => line.startsWith('sound player missing')).length, 1)

  // Once the player is there, the next phrase clears the warning, and a failure shows again.
  problem = null
  await worker.command('voice-alerts.test')
  await settle()
  assert.deepEqual(host.callsOf('statusBar.update').map((call) => call.text), ['Sound player missing', 'Voice on', 'Voice failed'])

  const system = await mountWith(silent(), { voice: 'system' }, { playerProblem: () => 'pw-play is not installed' })
  await settle()
  assert.ok(system.host.callsOf('statusBar.update').every((call) => call.text !== 'Sound player missing'))
})

test('nothing is downloaded with the setting off, for the system voice, or for a voice that is there', async () => {
  const settle = () => new Promise((resolve) => setTimeout(resolve, 5))
  const off = downloads()
  const first = await mountWith(silent(), { voice: 'mei', downloadVoices: false }, { missingModel: () => 'en_US-mei-high.onnx', download: off.download })
  await first.worker.command('voice-alerts.test')
  await settle()
  assert.equal(off.started.length, 0)
  assert.deepEqual(first.host.callsOf('statusBar.update').map((call: { text: string }) => call.text), ['Voice missing'])
  assert.match(first.host.callsOf('statusBar.update')[0].tooltip, /is not downloaded on this machine/)

  const system = downloads()
  const second = await mountWith(silent(), { voice: 'system' }, { missingModel: (name) => (name === 'system' ? null : 'x.onnx'), download: system.download })
  await second.worker.command('voice-alerts.test')
  await settle()
  assert.equal(system.started.length, 0)

  const here = downloads()
  const third = await mountWith(silent(), { voice: 'ryan' }, { download: here.download })
  await third.worker.command('voice-alerts.test')
  await settle()
  assert.equal(here.started.length, 0)
})

test('a voice chosen in Settings is downloaded at once, one at a time, also while muted; a stop of the worker stops the download', async () => {
  const runner = silent()
  const there = new Set(['ryan'])
  const { started, download } = downloads()
  const host = mockHost({ capabilities, settings: { voice: 'ryan', muted: true }, results: { 'workspace.list': { workspaces: [], truncated: false }, 'agents.list': { agents: [] } } })
  let orca: Parameters<typeof start>[0] | undefined
  let stop: (() => void) | undefined
  const module = {
    default: (api: Parameters<typeof start>[0]) => {
      orca = api
      stop = start(api, runner, { hostName: 'devbox1', turnRecord: async () => null, missingModel: (name) => (there.has(name ?? 'ryan') ? null : `${name}.onnx`), download })
    }
  }
  const worker = await mountWorker(module, { host, events: ['agent.status.changed'], commands: COMMANDS })
  const settle = () => new Promise((resolve) => setTimeout(resolve, 10))
  await settle()
  assert.equal(started.length, 0)
  await orca!.settings.set('voice', 'mei')
  await settle()
  assert.deepEqual(started.map((entry) => entry.model), ['en_US-mei-high'])
  // Muted stays what the status bar shows.
  assert.deepEqual(host.callsOf('statusBar.update').map((call: { text: string }) => call.text), ['Voice muted'])

  // Another voice, chosen during the download, waits for its turn.
  await orca!.settings.set('voice', 'cori')
  await settle()
  assert.equal(started.length, 1)
  there.add('mei')
  started[0].ok()
  await settle()
  assert.deepEqual(started.map((entry) => entry.model), ['en_US-mei-high', 'en_GB-cori-high'])

  assert.equal(started[1].signal.aborted, false)
  stop!()
  assert.equal(started[1].signal.aborted, true)
  started[1].fail(new Error('the download was stopped'))
  await settle()
  assert.equal(started.length, 2)
  assert.ok(!worker.logs.some((line: string) => line.startsWith('voice download failed')))
})

test('choosing another voice in Settings updates the status bar at once, with no alert', async () => {
  const runner = silent()
  const here = new Set(['ryan'])
  const host = mockHost({ capabilities, settings: { voice: 'cori' }, results: { 'workspace.list': { workspaces: [], truncated: false }, 'agents.list': { agents: [] } } })
  let orca: Parameters<typeof start>[0] | undefined
  const module = {
    default: (api: Parameters<typeof start>[0]) => {
      orca = api
      start(api, runner, { hostName: 'devbox1', turnRecord: async () => null, missingModel: (name) => (here.has(name ?? 'ryan') ? null : `${name}.onnx`) })
    }
  }
  await mountWorker(module, { host, events: ['agent.status.changed'], commands: COMMANDS })
  const settle = () => new Promise((resolve) => setTimeout(resolve, 10))
  const shown = () => host.callsOf('statusBar.update').map((call: { text: string }) => call.text)
  await settle()
  assert.deepEqual(shown(), ['Voice missing'])
  await orca!.settings.set('voice', 'ryan')
  await settle()
  assert.deepEqual(shown(), ['Voice missing', 'Voice on'])
  // A setting that does not change the state sends nothing.
  await orca!.settings.set('rate', 20)
  await settle()
  await orca!.settings.set('voice', 'amy')
  await settle()
  assert.deepEqual(shown(), ['Voice missing', 'Voice on', 'Voice missing'])
  assert.equal(runner.said.length, 0)
})

test('a status bar update that fails is tried again at the next alert', async () => {
  const runner = silent()
  let fail = true
  const host = mockHost({
    capabilities,
    settings: {},
    results: {
      'workspace.list': { workspaces: [], truncated: false },
      'agents.list': { agents: [] },
      'statusBar.update': () => {
        if (fail) throw new Error('status bar is busy')
        return { ok: true }
      }
    }
  })
  const module = { default: (api: Parameters<typeof start>[0]) => void start(api, runner, { hostName: 'devbox1', turnRecord: async () => null, missingModel: () => null }) }
  const worker = await mountWorker(module, { host, events: ['agent.status.changed'], commands: COMMANDS })
  const settle = () => new Promise((resolve) => setTimeout(resolve, 10))
  await settle()
  assert.equal(host.callsOf('statusBar.update').length, 1)
  // The phrase is still spoken, and the update is sent again.
  await worker.command('voice-alerts.test')
  await settle()
  assert.equal(runner.said.length, 1)
  assert.equal(host.callsOf('statusBar.update').length, 2)
  fail = false
  await worker.command('voice-alerts.test')
  await settle()
  assert.equal(host.callsOf('statusBar.update').length, 3)
  // Now Orca took it, so the next phrase sends nothing.
  await worker.command('voice-alerts.test')
  await settle()
  assert.equal(host.callsOf('statusBar.update').length, 3)
  assert.equal(runner.said.length, 3)
})

const DELL = { name: 'alsa_output.usb-Dell', label: 'Dell Speakerphone' }
const HDMI = { name: 'alsa_output.hdmi', label: 'Screen (HDMI)' }
const HEADSET = { name: 'bluez_output.1', label: 'Headset' }
const settle = () => new Promise((resolve) => setTimeout(resolve, 5))
const outputLogs = (worker: { logs: readonly string[] }) => worker.logs.filter((line) => line.startsWith('sound output:'))
const AWAY = "Headset is not connected now, so the alerts play on the system's sound output."
const SYSTEM_VOICE_NOTE = "The system voice always plays on the system's sound output. Choose a Piper voice in Settings to use this output."

test('the chosen sound output reaches the player by its own name; with none chosen, the outputs are not even listed', async () => {
  const runner = silent()
  let listed = 0
  const outputs = async () => {
    listed += 1
    return [DELL, HDMI]
  }
  const unset = await mountWith(runner, {}, { outputs })
  await unset.worker.command('voice-alerts.test')
  await settle()
  assert.equal(listed, 0)
  const { worker } = await mountWith(runner, {}, { outputs }, [], { output: HDMI })
  await worker.command('voice-alerts.test')
  await settle()
  await worker.command('voice-alerts.test')
  await settle()
  assert.equal(listed, 2)
  assert.deepEqual(runner.voices.map((voice) => voice.device), [undefined, 'alsa_output.hdmi', 'alsa_output.hdmi'])
  // The same thing is logged once, not at each alert.
  assert.deepEqual(outputLogs(worker), ['sound output: Screen (HDMI)'])
})

test('a chosen sound output that is away never costs the alert: the system output plays', async () => {
  const runner = silent()
  let list: () => Promise<(typeof DELL)[]> = async () => [DELL]
  const { worker } = await mountWith(runner, {}, { outputs: () => list() }, [], { output: HEADSET })
  await worker.command('voice-alerts.test')
  await settle()
  list = async () => {
    throw new Error('pw-dump not found')
  }
  await worker.command('voice-alerts.test')
  await settle()
  await worker.command('voice-alerts.test')
  await settle()
  list = async () => [DELL, HEADSET]
  await worker.command('voice-alerts.test')
  await settle()
  assert.equal(runner.said.length, 4)
  assert.deepEqual(runner.voices.map((voice) => voice.device), [undefined, undefined, undefined, 'bluez_output.1'])
  assert.deepEqual(outputLogs(worker), [
    `sound output: ${AWAY}`,
    "sound output: Voice Alerts could not list the sound outputs of this machine, so the alerts play on the system's sound output.",
    'sound output: Headset'
  ])
  // The reason of a failed list is logged once, though it failed twice.
  assert.equal(worker.logs.filter((line) => line === 'could not list the sound outputs: pw-dump not found').length, 1)
})

test('the system voice, and a platform with no choice of output, play on the system output and say why once', async () => {
  const system = silent()
  const first = await mountWith(system, { voice: 'system' }, { outputs: async () => [DELL] }, [], { output: DELL })
  await first.worker.command('voice-alerts.test')
  await settle()
  await first.worker.command('voice-alerts.test')
  await settle()
  assert.deepEqual(system.voices.map((voice) => voice.device), [undefined, undefined])
  assert.deepEqual(outputLogs(first.worker), [`sound output: ${SYSTEM_VOICE_NOTE}`])

  const mac = silent()
  const second = await mountWith(mac, {}, { outputs: null }, [], { output: DELL })
  await second.worker.command('voice-alerts.test')
  await settle()
  assert.deepEqual(mac.voices.map((voice) => voice.device), [undefined])
  assert.equal(outputLogs(second.worker).length, 1)
  assert.match(outputLogs(second.worker)[0], /on Linux only/)
  assert.equal(await second.worker.command('voice-alerts.next-output'), 'Voice Alerts can choose a sound output on Linux only')
  assert.deepEqual(second.host.data().storage.output, DELL)
  const state = await second.worker.request('output.get')
  assert.equal(state.supported, false)
  assert.deepEqual(state.outputs, [])
})

test('the next-output command steps through the outputs, keeps the choice, tells the panel, and speaks on it', async () => {
  const runner = silent()
  const { worker, host } = await mountWith(runner, {}, { outputs: async () => [DELL, HDMI] })
  const chosen: unknown[] = []
  const replies: unknown[] = []
  for (let step = 0; step < 3; step += 1) {
    replies.push(await worker.command('voice-alerts.next-output'))
    await settle()
    chosen.push(host.data().storage.output)
  }
  assert.deepEqual(replies, ['Voice alerts play on Dell Speakerphone', 'Voice alerts play on Screen (HDMI)', "Voice alerts play on the system's sound output"])
  assert.deepEqual(chosen, [DELL, HDMI, undefined])
  assert.deepEqual(runner.said, ['Voice alerts play here', 'Voice alerts play here', 'Voice alerts play here'])
  assert.deepEqual(runner.voices.map((voice) => voice.device), ['alsa_output.usb-Dell', 'alsa_output.hdmi', undefined])
  assert.deepEqual(worker.posts.map((post) => (post.payload as { chosen: unknown }).chosen), [DELL, HDMI, null])
  assert.ok(worker.posts.every((post) => post.event === 'output.changed'))
  assert.deepEqual(worker.refusals, [])
})

test('the next-output command changes nothing when the machine has no output, or cannot list them', async () => {
  const runner = silent()
  const none = await mountWith(runner, {}, { outputs: async () => [] }, [], { output: DELL })
  assert.equal(await none.worker.command('voice-alerts.next-output'), 'This machine has no sound output to choose')
  const broken = await mountWith(runner, {}, {
    outputs: async () => {
      throw new Error('no PipeWire')
    }
  }, [], { output: DELL })
  assert.equal(await broken.worker.command('voice-alerts.next-output'), 'Voice Alerts could not list the sound outputs of this machine')
  assert.deepEqual(none.host.data().storage.output, DELL)
  assert.deepEqual(broken.host.data().storage.output, DELL)
  assert.deepEqual(runner.said, [])
})

test('the panel gets the outputs that the machine has now, with the choice and why it is not used', async () => {
  const runner = silent()
  let list = [DELL, HDMI]
  const { worker } = await mountWith(runner, {}, { outputs: async () => list })
  assert.deepEqual(await worker.request('output.get'), { supported: true, outputs: [DELL, HDMI], chosen: null, note: null })

  // A headset that was turned on is in the next answer, with no restart.
  list = [DELL, HDMI, HEADSET]
  assert.deepEqual((await worker.request('output.get')).outputs, [DELL, HDMI, HEADSET])
  assert.deepEqual(await worker.request('output.choose', { name: HEADSET.name }), { supported: true, outputs: list, chosen: HEADSET, note: null })

  // Turned off again: it stays the choice, and the panel says where the alerts play meanwhile.
  list = [DELL, HDMI]
  assert.deepEqual(await worker.request('output.get'), { supported: true, outputs: [DELL, HDMI], chosen: HEADSET, note: AWAY })
  await settle()
  assert.deepEqual(runner.said, ['Voice alerts play here'])
})

test('the panel chooses an output or the system output; a name that the machine does not have changes nothing', async () => {
  const runner = silent()
  const { worker, host } = await mountWith(runner, {}, { outputs: async () => [DELL, HDMI] })
  assert.deepEqual((await worker.request('output.choose', { name: HDMI.name })).chosen, HDMI)
  await settle()
  assert.deepEqual(host.data().storage.output, HDMI)
  assert.deepEqual((await worker.request('output.choose', { name: '../../etc/passwd' })).chosen, HDMI)
  assert.deepEqual(host.data().storage.output, HDMI)
  assert.deepEqual((await worker.request('output.choose', { name: null })).chosen, null)
  await settle()
  assert.equal(host.data().storage.output, undefined)
  assert.deepEqual(runner.voices.map((voice) => voice.device), ['alsa_output.hdmi', undefined])
  assert.deepEqual(worker.posts.map((post) => post.event), ['output.changed', 'output.changed'])

  assert.deepEqual(await worker.request('voice.test'), { ok: true })
  await settle()
  assert.equal(runner.said.at(-1), 'Voice alerts are working')
  assert.deepEqual(worker.refusals, [])
})

test('with the system voice, the panel says that the chosen output is not used', async () => {
  const { worker } = await mountWith(silent(), { voice: 'system' }, { outputs: async () => [DELL] }, [], { output: DELL })
  assert.deepEqual(await worker.request('output.get'), { supported: true, outputs: [DELL], chosen: DELL, note: SYSTEM_VOICE_NOTE })
})
