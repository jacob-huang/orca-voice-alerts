import { assert, mockHost, mountWorker, test } from 'orca/testing'
import { start } from './worker'
import type { SpeechRunner, Voice } from './speaker'

const capabilities = ['agent:read', 'workspace:read', 'settings:own']

function mountWith(runner: SpeechRunner, settings: Record<string, boolean | number>, options: Parameters<typeof start>[2] = {}) {
  const host = mockHost({ capabilities, settings, results: { 'workspace.list': { workspaces: [], truncated: false } } })
  // Goes through start() so the tests never run the real spd-say.
  const module = { default: (orca: Parameters<typeof start>[0]) => void start(orca, runner, options) }
  return mountWorker(module, {
    host,
    events: ['agent.status.changed'],
    commands: ['voice-alerts.toggle-mute', 'voice-alerts.test']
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

test('the rate and volume settings reach the voice, with normal volume by default', async () => {
  const runner = silent()
  const { worker } = await mountWith(runner, { rate: 20, volume: 30 })
  await worker.command('voice-alerts.test')
  const plain = silent()
  const second = await mountWith(plain, {})
  await second.worker.command('voice-alerts.test')
  await new Promise((resolve) => setTimeout(resolve, 5))
  assert.deepEqual(runner.voices, [{ rate: 20, volume: 30 }])
  assert.deepEqual(plain.voices, [{ rate: 0, volume: 100 }])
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
  assert.match(runner.said[0], /^2:41\sPM\. Codex agent, Login work, in orca, finished: Fixed the login bug\.$/)
  assert.deepEqual(worker.refusals, [])
})
