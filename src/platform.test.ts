// Runs the real process code against stand-in commands, so the macOS paths get exercised on any OS.
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, assert, test } from 'orca/testing'
import { createMacSay, createPiper, removeStaleWavs, runnersFor, spdSay, wordsPerMinute, type SpeechRunner } from './speaker'

function stub(dir: string, name: string, body: string): string {
  const path = join(dir, name)
  writeFileSync(path, `#!/bin/sh\n${body}\n`)
  chmodSync(path, 0o755)
  return path
}

const run = (runner: SpeechRunner, text: string, rate = 0) =>
  new Promise<Error | null>((resolve) => void runner.speak(text, rate, resolve))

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

test('cancelling say stops the process', async () => {
  const { dir } = setup()
  const say = stub(dir, 'say', 'exec sleep 30')
  const started = Date.now()
  const result = new Promise<Error | null>((resolve) => {
    const handle = createMacSay(say).speak('x', 0, resolve)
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
