import { assert, mockHost, mountWorker, test } from 'orca/testing'
import { start } from './worker'
import type { SpeechRunner, Voice } from './speaker'

const capabilities = ['agent:read', 'workspace:read', 'settings:own']
// Every command in the manifest: the worker registers them all.
const COMMANDS = ['voice-alerts.toggle-mute', 'voice-alerts.test', 'voice-alerts.next-output']

type Listed = { terminalId: string | null; title: string | null; agent: string | null; state: 'working' | 'done'; stateStartedAt: number; sessionId?: string | null; task?: { title: string } | null }

function mountWith(runner: SpeechRunner, settings: Record<string, boolean | number | string>, options: Parameters<typeof start>[2] = {}, agents: Listed[] = []) {
  const host = mockHost({ capabilities, settings, results: { 'workspace.list': { workspaces: [], truncated: false }, 'agents.list': { agents } } })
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
const settle = () => new Promise((resolve) => setTimeout(resolve, 5))
const outputLogs = (worker: { logs: readonly string[] }) => worker.logs.filter((line) => line.startsWith('sound output:'))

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
  const { worker } = await mountWith(runner, { outputDevice: ' hdmi ' }, { outputs })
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
  let list: (() => Promise<typeof DELL[]>) = async () => [DELL]
  const { worker } = await mountWith(runner, { outputDevice: 'Headset' }, { outputs: () => list() })
  await worker.command('voice-alerts.test')
  await settle()
  list = async () => {
    throw new Error('pw-dump not found')
  }
  await worker.command('voice-alerts.test')
  await settle()
  list = async () => [DELL, { name: 'bluez_output.1', label: 'Headset' }]
  await worker.command('voice-alerts.test')
  await settle()
  assert.equal(runner.said.length, 3)
  assert.deepEqual(runner.voices.map((voice) => voice.device), [undefined, undefined, 'bluez_output.1'])
  assert.deepEqual(outputLogs(worker), [
    `sound output: "Headset" is not on this machine now, so the system's output plays`,
    `sound output: could not list the outputs, so the system's output plays: pw-dump not found`,
    'sound output: Headset'
  ])
})

test('the system voice, and a platform with no choice of output, play on the system output and say why once', async () => {
  const system = silent()
  const first = await mountWith(system, { outputDevice: 'Dell', voice: 'system' }, { outputs: async () => [DELL] })
  await first.worker.command('voice-alerts.test')
  await settle()
  await first.worker.command('voice-alerts.test')
  await settle()
  assert.deepEqual(system.voices.map((voice) => voice.device), [undefined, undefined])
  assert.deepEqual(outputLogs(first.worker), [`sound output: the system voice cannot choose one, so "Dell" is not used and the system's output plays`])

  const mac = silent()
  const second = await mountWith(mac, { outputDevice: 'Dell' }, { outputs: null })
  await second.worker.command('voice-alerts.test')
  await settle()
  assert.deepEqual(mac.voices.map((voice) => voice.device), [undefined])
  assert.deepEqual(outputLogs(second.worker), [`sound output: this platform cannot choose one, so "Dell" is not used and the system's output plays`])
  assert.equal(await second.worker.command('voice-alerts.next-output'), 'Voice Alerts can choose a sound output on Linux only')
  assert.equal(second.host.data().settings.outputDevice, 'Dell')
})

test('the next-output command steps through the outputs, keeps the choice, and speaks on it', async () => {
  const runner = silent()
  const { worker, host } = await mountWith(runner, {}, { outputs: async () => [DELL, HDMI] })
  const chosen: unknown[] = []
  const replies: unknown[] = []
  for (let step = 0; step < 3; step += 1) {
    replies.push(await worker.command('voice-alerts.next-output'))
    await settle()
    chosen.push(host.data().settings.outputDevice)
  }
  assert.deepEqual(replies, ['Voice alerts play on Dell Speakerphone', 'Voice alerts play on Screen (HDMI)', "Voice alerts play on the system's sound output"])
  assert.deepEqual(chosen, ['Dell Speakerphone', 'Screen (HDMI)', ''])
  assert.deepEqual(runner.said, ['Voice alerts play here', 'Voice alerts play here', 'Voice alerts play here'])
  assert.deepEqual(runner.voices.map((voice) => voice.device), ['alsa_output.usb-Dell', 'alsa_output.hdmi', undefined])
  assert.deepEqual(worker.refusals, [])
})

test('the next-output command changes nothing when the machine has no output, or cannot list them', async () => {
  const runner = silent()
  const none = await mountWith(runner, { outputDevice: 'Dell' }, { outputs: async () => [] })
  assert.equal(await none.worker.command('voice-alerts.next-output'), 'This machine has no sound output to choose')
  const broken = await mountWith(runner, { outputDevice: 'Dell' }, {
    outputs: async () => {
      throw new Error('no PipeWire')
    }
  })
  assert.equal(await broken.worker.command('voice-alerts.next-output'), 'Voice Alerts could not list the sound outputs of this machine')
  assert.equal(none.host.data().settings.outputDevice, 'Dell')
  assert.equal(broken.host.data().settings.outputDevice, 'Dell')
  assert.deepEqual(runner.said, [])
})
