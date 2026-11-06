import { assert, mockHost, mountWorker, test } from 'orca/testing'
import { start } from './worker'
import type { SpeechRunner } from './speaker'

const capabilities = ['agent:read', 'workspace:read', 'settings:own']

function mountWith(runner: SpeechRunner, settings: Record<string, boolean | number>) {
  const host = mockHost({ capabilities, settings })
  // Goes through start() so the tests never run the real spd-say.
  const module = { default: (orca: Parameters<typeof start>[0]) => void start(orca, runner) }
  return mountWorker(module, {
    host,
    events: ['agent.status.changed'],
    commands: ['voice-alerts.toggle-mute', 'voice-alerts.test']
  }).then((worker) => ({ worker, host }))
}

const silent = (): SpeechRunner & { cancels: number; said: string[] } => {
  const runner = {
    cancels: 0,
    said: [] as string[],
    speak(text: string, _rate: number, done: (error: Error | null) => void) {
      runner.said.push(text)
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
})
