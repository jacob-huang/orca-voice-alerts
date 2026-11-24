// Runs the real process code against stand-in commands, so the macOS paths get exercised on any OS.
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, assert, test } from 'orca/testing'
import { createMacSay, createPiper, createSpdSay, removeStaleWavs, runnersFor, spdSay, wordsPerMinute, type SpeechRunner } from './speaker'

function stub(dir: string, name: string, body: string): string {
  const path = join(dir, name)
  writeFileSync(path, `#!/bin/sh\n${body}\n`)
  chmodSync(path, 0o755)
  return path
}

const run = (runner: SpeechRunner, text: string, rate = 0, volume = 100) =>
  new Promise<Error | null>((resolve) => void runner.speak(text, { rate, volume }, resolve))

const dirs: string[] = []
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

const setup = () => {
  const dir = mkdtempSync(join(tmpdir(), 'voice-alerts-test-'))
  dirs.push(dir)
  const log = join(dir, 'log')
  // Stands in for Piper: writes the output file it was asked for and records what it heard.
  const piper = stub(dir, 'piper', `
cat > "${log}.text"
while [ $# -gt 0 ]; do
  case "$1" in --length-scale) echo "scale=$2" >> "${log}" ;; --output_file) shift; echo wav > "$1" ;; esac
  shift
done`)
  return { dir, log, piper }
}

test('each platform gets its own player and backup voice', () => {
  const mac = runnersFor('darwin')
  const linux = runnersFor('linux')
  assert.equal(mac.player, '/usr/bin/afplay')
  assert.equal(linux.player, 'pw-play')
  assert.equal(linux.backup, spdSay)
  assert.notEqual(mac.backup, spdSay)
})

test('Piper renders a file, the player gets it, and the file is cleaned up', async () => {
  const { dir, log, piper } = setup()
  const player = stub(dir, 'afplay', `echo "play=$1" >> "${log}"; test -f "$1"`)
  assert.equal(await run(createPiper(player, piper, 'model'), 'Agent in home needs input', 100), null)
  assert.equal(readFileSync(`${log}.text`, 'utf8'), 'Agent in home needs input')
  const lines = readFileSync(log, 'utf8').trim().split('\n')
  assert.equal(lines[0], 'scale=0.5')
  const wav = lines[1].replace('play=', '')
  assert.match(wav, /voice-alerts-.*\.wav$/)
  assert.equal(existsSync(wav), false)
})

test('a missing player and a missing Piper both report an error', async () => {
  const { dir, piper } = setup()
  assert.ok(await run(createPiper(join(dir, 'no-player'), piper, 'model'), 'x'))
  assert.ok(await run(createPiper('true', join(dir, 'no-piper'), 'model'), 'x'))
})

test('say gets the rate as words per minute and the text as one argument', async () => {
  const { dir, log } = setup()
  const say = stub(dir, 'say', `printf '%s|' "$@" > "${log}"`)
  assert.equal(await run(createMacSay(say), 'Agent in my project finished', -100), null)
  assert.equal(readFileSync(log, 'utf8'), '-r|88|Agent in my project finished|')
})

test('the player gets no volume option at 100, and its own option below it', async () => {
  const { dir, log, piper } = setup()
  const player = stub(dir, 'player', `printf '%s|' "$@" | sed 's/[^|]*voice-alerts-[^|]*/WAV/' >> "${log}.args"; echo >> "${log}.args"`)
  await run(createPiper(player, piper, 'model'), 'x', 0, 100)
  await run(createPiper(player, piper, 'model'), 'x', 0, 40)
  await run(createPiper(player, piper, 'model', '--volume'), 'x', 0, 40)
  assert.deepEqual(readFileSync(`${log}.args`, 'utf8').trim().split('\n'), ['WAV|', '-v|0.4|WAV|', '--volume|0.4|WAV|'])
})

test('the player gets the chosen sound output as its target, only where it has that option', async () => {
  const { dir, log, piper } = setup()
  const player = stub(dir, 'player', `printf '%s|' "$@" | sed 's/[^|]*voice-alerts-[^|]*/WAV/' >> "${log}.args"; echo >> "${log}.args"`)
  const speak = (runner: SpeechRunner, volume: number, device?: string) =>
    new Promise<Error | null>((resolve) => void runner.speak('x', { rate: 0, volume, device }, resolve))
  const linux = createPiper(player, piper, 'model', '--volume', '--target')
  await speak(linux, 100, 'alsa_output.usb-Dell')
  await speak(linux, 40, '-odd name')
  await speak(linux, 100)
  await speak(createPiper(player, piper, 'model', '-v'), 100, 'alsa_output.usb-Dell')
  assert.deepEqual(readFileSync(`${log}.args`, 'utf8').trim().split('\n'), [
    '--target|alsa_output.usb-Dell|WAV|',
    '--volume|0.4|--target|-odd name|WAV|',
    'WAV|',
    'WAV|'
  ])
  assert.equal(runnersFor('linux').targetFlag, '--target')
  assert.equal(runnersFor('darwin').targetFlag, undefined)
})

test('macOS and Linux players use their own volume option', () => {
  assert.equal(runnersFor('darwin').volumeFlag, '-v')
  assert.equal(runnersFor('linux').volumeFlag, '--volume')
})

test('say gets the volume as an embedded command, and nothing at 100', async () => {
  const { dir, log } = setup()
  const say = stub(dir, 'say', `printf '%s|' "$@" > "${log}"`)
  assert.equal(await run(createMacSay(say), 'Agent in my project finished', 0, 40), null)
  assert.equal(readFileSync(log, 'utf8'), '-r|175|[[volm 0.4]] Agent in my project finished|')
  assert.equal(await run(createMacSay(say), 'Agent in my project finished', 0, 100), null)
  assert.equal(readFileSync(log, 'utf8'), '-r|175|Agent in my project finished|')
})

test('spd-say gets the volume as -i, and nothing at 100', async () => {
  const { dir, log } = setup()
  const spd = stub(dir, 'spd-say', `printf '%s|' "$@" > "${log}"`)
  assert.equal(await run(createSpdSay(spd), 'Agent in home failed', 0, 40), null)
  assert.equal(readFileSync(log, 'utf8'), '--wait|--rate|0|-i|-60|Agent in home failed|')
  assert.equal(await run(createSpdSay(spd), 'Agent in home failed', 0, 100), null)
  assert.equal(readFileSync(log, 'utf8'), '--wait|--rate|0|Agent in home failed|')
})

test('cancelling say stops the process', async () => {
  const { dir } = setup()
  const say = stub(dir, 'say', 'exec sleep 30')
  const started = Date.now()
  const result = new Promise<Error | null>((resolve) => {
    const handle = createMacSay(say).speak('x', { rate: 0, volume: 100 }, resolve)
    setTimeout(() => handle.cancel(), 50)
  })
  assert.ok(await result)
  assert.ok(Date.now() - started < 5000)
})

test('leftover Piper files are removed once too old to be playing, and nothing else is', () => {
  const { dir } = setup()
  const now = Date.now()
  const file = (name: string, ageMs: number) => {
    const path = join(dir, name)
    writeFileSync(path, 'wav')
    const at = (now - ageMs) / 1000
    utimesSync(path, at, at)
    return path
  }
  const hour = 60 * 60_000
  const stale = file('voice-alerts-0f8e2c4a-1b3d-4e5f-8a9b-0c1d2e3f4a5b.wav', hour)
  const playing = file('voice-alerts-1f8e2c4a-1b3d-4e5f-8a9b-0c1d2e3f4a5b.wav', 60_000)
  const other = file('voice-alerts-notes.wav', hour)
  const folder = join(dir, 'voice-alerts-2f8e2c4a-1b3d-4e5f-8a9b-0c1d2e3f4a5b.wav')
  mkdirSync(folder)
  utimesSync(folder, (now - hour) / 1000, (now - hour) / 1000)

  assert.equal(removeStaleWavs(dir, now), 1)
  assert.equal(existsSync(stale), false)
  assert.equal(existsSync(playing), true)
  assert.equal(existsSync(other), true)
  assert.equal(existsSync(folder), true)
  assert.equal(removeStaleWavs(join(dir, 'missing'), now), 0)
})

test('words per minute stay in a usable range', () => {
  assert.equal(wordsPerMinute(0), 175)
  assert.equal(wordsPerMinute(100), 263)
  assert.equal(wordsPerMinute(-100), 88)
})

test('Piper gets the model file of the chosen voice', async () => {
  const { dir, log } = setup()
  const piper = stub(dir, 'piper-model', `
cat > /dev/null
while [ $# -gt 0 ]; do
  case "$1" in --model) echo "model=$2" >> "${log}" ;; --output_file) shift; echo wav > "$1" ;; esac
  shift
done`)
  const player = stub(dir, 'afplay', 'true')
  const runner = createPiper(player, piper, (name) => `/voices/${name ?? 'default'}.onnx`)
  const speak = (name?: string) => new Promise<Error | null>((resolve) => void runner.speak('Agent in home completed', { rate: 0, volume: 100, name }, resolve))
  assert.equal(await speak('amy'), null)
  assert.equal(await speak(), null)
  assert.deepEqual(readFileSync(log, 'utf8').trim().split('\n'), ['model=/voices/amy.onnx', 'model=/voices/default.onnx'])
})
