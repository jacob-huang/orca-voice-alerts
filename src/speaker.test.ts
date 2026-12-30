import { assert, test } from 'orca/testing'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DEFAULT_VOICE, PIPER_VOICES, SYSTEM_VOICE, createPiper, createSpeaker, lengthScale, missingModel, modelFor, playerVolume, spdVolume, withFallback, type SpeechRunner, type Voice, onPath, playerProblem } from './speaker'

const NORMAL: Voice = { rate: 0, volume: 100 }
const tick = () => new Promise((resolve) => setTimeout(resolve, 5))

function fakeRunner() {
  const started: { text: string; voice: Voice; done: (error: Error | null) => void; cancelled: boolean }[] = []
  const state = { cancelAll: 0 }
  const runner: SpeechRunner = {
    speak(text, voice, done) {
      const entry = { text, voice, done, cancelled: false }
      started.push(entry)
      return { cancel: () => { entry.cancelled = true } }
    },
    cancelAll: () => { state.cancelAll += 1 }
  }
  return { runner, started, state }
}

test('speaks one at a time, in order, at the set rate and volume', async () => {
  const { runner, started } = fakeRunner()
  const speaker = createSpeaker({ runner, voice: () => ({ rate: 20, volume: 40 }), onError: () => {} })
  speaker.say('a')
  speaker.say('b')
  await tick()
  assert.deepEqual(started.map((s) => s.text), ['a'])
  assert.deepEqual(started[0].voice, { rate: 20, volume: 40 })
  started[0].done(null)
  await tick()
  assert.deepEqual(started.map((s) => s.text), ['a', 'b'])
})

test('a full queue drops the oldest waiting phrase', async () => {
  const { runner, started } = fakeRunner()
  const speaker = createSpeaker({ runner, voice: () => NORMAL, onError: () => {}, maxQueued: 2 })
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
  const speaker = createSpeaker({ runner, voice: () => NORMAL, onError: () => {} })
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
  const speaker = createSpeaker({ runner, voice: () => NORMAL, onError: (e) => errors.push(e.message) })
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

test('the volume setting maps to each program, with 100 as normal', () => {
  assert.equal(playerVolume(100), 1)
  assert.equal(playerVolume(40), 0.4)
  assert.equal(playerVolume(0), 0)
  assert.equal(spdVolume(100), 0)
  assert.equal(spdVolume(40), -60)
  assert.equal(spdVolume(0), -100)
})

test('a volume outside 0 to 100 is held inside it', () => {
  assert.equal(playerVolume(150), 1)
  assert.equal(playerVolume(-5), 0)
  assert.equal(spdVolume(150), 0)
})

test('a volume that is not a number counts as normal', () => {
  assert.equal(playerVolume(Number.NaN), 1)
  assert.equal(spdVolume(Number.NaN), 0)
})

test('Piper runs with onnxruntime telemetry turned off', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'voice-alerts-test-'))
  try {
    // A stand-in for Piper that writes down the switch it was given, then fails, so no player starts.
    const seen = join(dir, 'seen')
    const bin = join(dir, 'piper')
    writeFileSync(bin, `#!/bin/sh\nprintf '%s' "$ORT_DISABLE_TELEMETRY" > '${seen}'\nexit 1\n`, { mode: 0o755 })
    const error = await new Promise<Error | null>((resolve) => createPiper('true', bin, 'model.onnx').speak('Hello', NORMAL, resolve))
    assert.ok(error)
    assert.equal(readFileSync(seen, 'utf8'), '1')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('a failed voice falls back to the backup; a working one does not', async () => {
  const primary = fakeRunner()
  const backup = fakeRunner()
  const fallbacks: string[] = []
  const runner = withFallback(primary.runner, backup.runner, (e) => fallbacks.push(e.message))
  const results: (Error | null)[] = []
  runner.speak('a', NORMAL, (e) => results.push(e))
  primary.started[0].done(null)
  assert.deepEqual(results, [null])
  assert.equal(backup.started.length, 0)
  runner.speak('b', NORMAL, (e) => results.push(e))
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
  const handle = withFallback(primary.runner, backup.runner, () => {}).speak('a', NORMAL, (e) => results.push(e))
  handle.cancel()
  assert.equal(primary.started[0].cancelled, true)
  primary.started[0].done(new Error('killed'))
  assert.equal(backup.started.length, 0)
  assert.equal(results.length, 1)
})

test('the system voice, when chosen, speaks at once with no try of Piper', () => {
  const primary = fakeRunner()
  const backup = fakeRunner()
  const fallbacks: string[] = []
  const runner = withFallback(primary.runner, backup.runner, (e) => fallbacks.push(e.message))
  const results: (Error | null)[] = []
  const handle = runner.speak('a', { ...NORMAL, name: SYSTEM_VOICE }, (e) => results.push(e))
  assert.equal(primary.started.length, 0)
  assert.deepEqual(backup.started.map((s) => s.text), ['a'])
  handle.cancel()
  assert.equal(backup.started[0].cancelled, true)
  backup.started[0].done(null)
  assert.deepEqual(results, [null])
  assert.deepEqual(fallbacks, [])
})

test('each voice in the list has its model file, and an unknown name gets the default voice', () => {
  assert.equal(modelFor('ryan', '/voices'), '/voices/en_US-ryan-high.onnx')
  assert.equal(modelFor('lessac-high', '/voices'), '/voices/en_US-lessac-high.onnx')
  assert.equal(modelFor('ljspeech', '/voices'), '/voices/en_US-ljspeech-high.onnx')
  assert.equal(modelFor('cori', '/voices'), '/voices/en_GB-cori-high.onnx')
  assert.equal(modelFor('mei', '/voices'), '/voices/en_US-mei-high.onnx')
  assert.equal(modelFor('lessac', '/voices'), '/voices/en_US-lessac-medium.onnx')
  assert.equal(modelFor('amy', '/voices'), '/voices/en_US-amy-medium.onnx')
  const fallback = modelFor(DEFAULT_VOICE, '/voices')
  assert.equal(modelFor(undefined, '/voices'), fallback)
  assert.equal(modelFor('', '/voices'), fallback)
  assert.equal(modelFor('../../etc/passwd', '/voices'), fallback)
  assert.equal(modelFor('toString', '/voices'), fallback)
  assert.equal(modelFor(SYSTEM_VOICE, '/voices'), fallback)
})

test('a voice is missing when its model or its settings file is not there; the system voice needs none', () => {
  const dir = mkdtempSync(join(tmpdir(), 'voice-alerts-test-'))
  try {
    writeFileSync(join(dir, 'en_US-ryan-high.onnx'), '')
    // A download that stopped halfway: Piper cannot use the model without its settings file.
    assert.equal(missingModel('ryan', dir), 'en_US-ryan-high.onnx.json')
    writeFileSync(join(dir, 'en_US-ryan-high.onnx.json'), '{}')
    assert.equal(missingModel('ryan', dir), null)
    writeFileSync(join(dir, 'en_US-amy-medium.onnx.json'), '{}')
    assert.equal(missingModel('amy', dir), 'en_US-amy-medium.onnx')
    assert.equal(missingModel('cori', dir), 'en_GB-cori-high.onnx')
    // An unknown name speaks with the default voice, so that is the file it needs.
    assert.equal(missingModel('nobody', dir), null)
    assert.equal(missingModel(undefined, join(dir, 'absent')), 'en_US-ryan-high.onnx')
    assert.equal(missingModel(SYSTEM_VOICE, join(dir, 'absent')), null)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('the Voice setting in the manifest lists exactly the voices the code knows', async () => {
  const { readFileSync } = await import('node:fs')
  const manifest = JSON.parse(readFileSync(new URL('../orca-plugin.json', import.meta.url), 'utf8'))
  const setting = manifest.contributes.settings.find((entry: { key: string }) => entry.key === 'voice')
  assert.deepEqual(setting.enum, [...Object.keys(PIPER_VOICES), SYSTEM_VOICE])
  assert.equal(setting.enumLabels.length, setting.enum.length)
  assert.equal(setting.default, DEFAULT_VOICE)
})

test('Linux without pw-play says what to install, and whether anything can be heard', () => {
  const has = (...names: string[]) => (name: string) => names.includes(name)
  assert.equal(playerProblem('linux', has('pw-play')), null)
  assert.equal(playerProblem('darwin', has()), null)
  assert.match(playerProblem('linux', has('spd-say'))!, /The system voice speaks\. .*sudo apt install pipewire-bin/)
  assert.match(playerProblem('linux', has())!, /No alert can be heard\./)
})

test('a program is found on the PATH only when it is there', () => {
  assert.equal(onPath('sh', '/nowhere:/bin'), true)
  assert.equal(onPath('sh', '/nowhere'), false)
})
