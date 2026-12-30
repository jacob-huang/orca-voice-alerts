import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, assert, test } from 'orca/testing'
import { PIPER_PACKAGE, installPiper, runProgram, type Run } from './install'

const dirs: string[] = []
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})
const folder = () => {
  const dir = mkdtempSync(join(tmpdir(), 'voice-alerts-test-'))
  dirs.push(dir)
  writeFileSync(join(dir, 'python3'), '')
  return dir
}
const signal = () => new AbortController().signal
const failure = (promise: Promise<void>) => promise.then(() => assert.fail('it worked'), (error: Error) => error.message)

/** Stands in for the programs: records each call, and pip makes the Piper program. */
function programs(home: string) {
  const calls: string[][] = []
  const run: Run = async (file, args) => {
    calls.push([file, ...args])
    if (!args.includes('pip')) return
    mkdirSync(join(home, 'venv/bin'), { recursive: true })
    writeFileSync(join(home, 'venv/bin/piper'), '')
  }
  return { calls, run }
}

test('Piper is installed into its own environment, at one version, from ready-built packages', async () => {
  const home = folder()
  const { calls, run } = programs(home)
  const python = join(home, 'python3')
  await installPiper(home, signal(), { run, pythons: [join(home, 'none'), python] })
  assert.deepEqual(calls, [
    [python, '-m', 'venv', '--clear', join(home, 'venv')],
    [join(home, 'venv/bin/python'), '-m', 'pip', 'install', '--only-binary=:all:', PIPER_PACKAGE]
  ])
  assert.equal(existsSync(join(home, 'venv/bin/piper')), true)

  // A Piper that is there is left as it is.
  await installPiper(home, signal(), { run, pythons: [python] })
  assert.equal(calls.length, 2)
})

test('a machine with no Python, or a pip that fails, says why', async () => {
  const home = folder()
  const { calls, run } = programs(home)
  assert.match(await failure(installPiper(home, signal(), { run, pythons: [join(home, 'none')] })), /Python 3 is not installed/)
  assert.equal(calls.length, 0)
  const broken: Run = async (_file, args) => {
    if (args.includes('pip')) throw new Error('no network')
  }
  assert.match(await failure(installPiper(home, signal(), { run: broken, pythons: [join(home, 'python3')] })), /no network/)
})

test('a failed program says why, also when it says it on its standard output', async () => {
  const sh = (script: string) => failure(runProgram('/bin/sh', ['-c', script], signal()))
  // As `python3 -m venv` does on Ubuntu without python3-venv.
  assert.equal(await sh('echo "The virtual environment was not created successfully because ensurepip is not"; echo "available."; echo; echo "Failing command: x"; exit 1'), 'the python3-venv package is not installed')
  assert.equal(await sh('echo progress; echo "ERROR: no network" >&2; exit 1'), 'ERROR: no network')
  assert.equal(await sh('echo "disk is full"; exit 1'), 'disk is full')
})

test('a Python that Piper has no packages for is passed over, and its environment is made again', async () => {
  const home = folder()
  const { calls, run } = programs(home)
  const [newer, older] = [join(home, 'python3'), join(home, 'python3.9')]
  writeFileSync(older, '')
  let made = ''
  const exec: Run = async (file, args, stop) => {
    if (args.includes('venv')) made = file
    if (args.includes('pip') && made === newer) throw new Error('No matching distribution found for onnxruntime')
    await run(file, args, stop)
  }
  await installPiper(home, signal(), { run: exec, pythons: [newer, older] })
  assert.equal(existsSync(join(home, 'venv/bin/piper')), true)
  assert.deepEqual(calls.filter((call) => call.includes('venv')).map((call) => call[0]), [newer, older])
  assert.ok(calls.every((call) => !call.includes('venv') || call.includes('--clear')))
})

test('a stopped install tries no other Python', async () => {
  const home = folder()
  const other = join(home, 'python3.9')
  writeFileSync(other, '')
  const abort = new AbortController()
  let calls = 0
  const run: Run = async () => {
    calls += 1
    abort.abort()
    throw new Error('stopped')
  }
  assert.match(await failure(installPiper(home, abort.signal, { run, pythons: [join(home, 'python3'), other] })), /stopped/)
  assert.equal(calls, 1)
})
