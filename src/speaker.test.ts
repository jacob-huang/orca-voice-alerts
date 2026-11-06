import { assert, test } from 'orca/testing'
import { createSpeaker, lengthScale, withFallback, type SpeechRunner } from './speaker'

const tick = () => new Promise((resolve) => setTimeout(resolve, 5))

function fakeRunner() {
  const started: { text: string; rate: number; done: (error: Error | null) => void; cancelled: boolean }[] = []
  const state = { cancelAll: 0 }
  const runner: SpeechRunner = {
    speak(text, rate, done) {
      const entry = { text, rate, done, cancelled: false }
      started.push(entry)
      return { cancel: () => { entry.cancelled = true } }
    },
    cancelAll: () => { state.cancelAll += 1 }
  }
  return { runner, started, state }
}

test('speaks one at a time, in order, at the set rate', async () => {
  const { runner, started } = fakeRunner()
  const speaker = createSpeaker({ runner, rate: () => 20, onError: () => {} })
  speaker.say('a')
  speaker.say('b')
  await tick()
  assert.deepEqual(started.map((s) => s.text), ['a'])
  assert.equal(started[0].rate, 20)
  started[0].done(null)
  await tick()
  assert.deepEqual(started.map((s) => s.text), ['a', 'b'])
})

test('a full queue drops the oldest waiting phrase', async () => {
  const { runner, started } = fakeRunner()
  const speaker = createSpeaker({ runner, rate: () => 0, onError: () => {}, maxQueued: 2 })
  speaker.say('a')
  await tick()
  for (const text of ['b', 'c', 'd']) speaker.say(text)
  for (let i = 0; i < 3; i += 1) {
    started.at(-1)?.done(null)
    await tick()
  }
  assert.deepEqual(started.map((s) => s.text), ['a', 'c', 'd'])
})

test('stop silences what is speaking and clears the queue', async () => {
  const { runner, started, state } = fakeRunner()
  const speaker = createSpeaker({ runner, rate: () => 0, onError: () => {} })
  speaker.say('a')
  await tick()
  speaker.say('b')
  speaker.stop()
  assert.equal(started[0].cancelled, true)
  assert.equal(state.cancelAll, 1)
  started[0].done(new Error('killed'))
  await tick()
  assert.equal(started.length, 1)
})

test('a failure is reported and the next phrase still plays', async () => {
  const { runner, started } = fakeRunner()
  const errors: string[] = []
  const speaker = createSpeaker({ runner, rate: () => 0, onError: (e) => errors.push(e.message) })
  speaker.say('a')
  speaker.say('b')
  await tick()
  started[0].done(new Error('spd-say missing'))
  await tick()
  assert.deepEqual(errors, ['spd-say missing'])
  assert.equal(started.length, 2)
})

test('the rate setting maps to Piper length scale, faster being shorter', () => {
  assert.equal(lengthScale(0), 1)
  assert.equal(lengthScale(100), 0.5)
  assert.equal(lengthScale(-100), 1.5)
})

test('a failed voice falls back to the backup; a working one does not', async () => {
  const primary = fakeRunner()
  const backup = fakeRunner()
  const fallbacks: string[] = []
  const runner = withFallback(primary.runner, backup.runner, (e) => fallbacks.push(e.message))
  const results: (Error | null)[] = []
  runner.speak('a', 0, (e) => results.push(e))
  primary.started[0].done(null)
  assert.deepEqual(results, [null])
  assert.equal(backup.started.length, 0)
  runner.speak('b', 0, (e) => results.push(e))
  primary.started[1].done(new Error('no piper'))
  assert.deepEqual(fallbacks, ['no piper'])
  assert.deepEqual(backup.started.map((s) => s.text), ['b'])
  backup.started[0].done(null)
  assert.deepEqual(results, [null, null])
})

test('cancelling does not fall back, so stop stays silent', () => {
  const primary = fakeRunner()
  const backup = fakeRunner()
  const results: (Error | null)[] = []
  const handle = withFallback(primary.runner, backup.runner, () => {}).speak('a', 0, (e) => results.push(e))
  handle.cancel()
  assert.equal(primary.started[0].cancelled, true)
  primary.started[0].done(new Error('killed'))
  assert.equal(backup.started.length, 0)
  assert.equal(results.length, 1)
})
