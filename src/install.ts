// Installs Piper on a machine that lacks it. With download.ts, this is what uses the network.
import { execFile } from 'node:child_process'
import { existsSync, mkdirSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { downloadFile, type VoiceFile } from './download'
import { piperEnv } from './speaker'

/** The Piper release that is installed. A newer one needs a new version here, and a release. */
export const PIPER_PACKAGE = 'piper-tts==1.9.3'

/**
 * The pip that installs it. Debian and Ubuntu leave `ensurepip` out of Python, so the environment gets no pip of its
 * own: this file is downloaded, checked and run. It is the last pip that runs on Python 3.9, which macOS has.
 */
export const PIP_WHEEL: VoiceFile = {
  name: 'pip-26.0.1-py3-none-any.whl',
  url: 'https://files.pythonhosted.org/packages/de/f0/c81e05b613866b76d2d1066490adf1a3dbc4ee9d9c839961c3fc8a6997af/pip-26.0.1-py3-none-any.whl',
  size: 1787723,
  sha256: 'bdb1b08f4274833d62c1aa29e20907365a2ceb950410df15fc9521bad440122b'
}

// Absolute paths, because Orca starts workers with a reduced environment. Homebrew's are newer than the system's.
const PYTHONS = ['/opt/homebrew/bin/python3', '/usr/local/bin/python3', '/usr/bin/python3']
// A slow network needs minutes for onnxruntime and Piper. This only guards against a hung process.
const STEP_TIMEOUT_MS = 20 * 60_000

export type Run = (file: string, args: string[], signal: AbortSignal) => Promise<void>

/** Why a program failed, in one line. Some say it on the error output, some on the standard output. */
function reasonOf(stdout: string, stderr: string): string | undefined {
  return (stderr.trim() || stdout.trim()).split('\n').pop()
}

export const runProgram: Run = (file, args, signal) =>
  new Promise((resolve, reject) => {
    execFile(file, args, { signal, timeout: STEP_TIMEOUT_MS, env: piperEnv(), maxBuffer: 10_000_000 }, (error, stdout, stderr) => {
      if (error) reject(new Error(reasonOf(stdout, stderr) || error.message))
      else resolve()
    })
  })

export type InstallOptions = {
  /** Tests set these, to run no program and to stay off the network. */
  download?: (file: VoiceFile, dir: string, options: { signal: AbortSignal }) => Promise<void>
  run?: Run
  pythons?: string[]
  platform?: NodeJS.Platform
}

/**
 * Installs Piper into `<home>/venv`, where the plugin looks for it. A Piper that is there is left as it is.
 * A part install, such as one that a stopped worker leaves, is made again by the next run.
 */
export async function installPiper(home: string, signal: AbortSignal, options: InstallOptions = {}): Promise<void> {
  const exec = options.run ?? runProgram
  const venv = join(home, 'venv')
  const wheel = join(home, PIP_WHEEL.name)
  if (existsSync(join(venv, 'bin/piper'))) return
  const darwin = (options.platform ?? process.platform) === 'darwin'
  // Each Python in turn: a very new one can lack the packages that Piper needs, when an older one has them.
  let failure: unknown = new Error('Python 3 is not installed on this machine')
  for (const python of (options.pythons ?? PYTHONS).filter((path) => existsSync(path))) {
    try {
      // Without the developer tools, the macOS /usr/bin/python3 only opens a window that asks to install them.
      if (python === '/usr/bin/python3' && darwin && !(await exec('/usr/bin/xcode-select', ['-p'], signal).then(() => true, () => false))) continue
      // --clear: a part install, or one made by another Python, is made again.
      await exec(python, ['-m', 'venv', '--clear', '--without-pip', venv], signal)
      mkdirSync(home, { recursive: true })
      if (!existsSync(wheel)) await (options.download ?? downloadFile)(PIP_WHEEL, home, { signal })
      // Only ready-built packages, so that no package runs its build script here.
      await exec(join(venv, 'bin/python'), [join(wheel, 'pip'), 'install', '--only-binary=:all:', PIPER_PACKAGE], signal)
      if (!existsSync(join(venv, 'bin/piper'))) throw new Error('pip finished, but Piper is not there')
      rmSync(wheel, { force: true })
      return
    } catch (error) {
      if (signal.aborted) throw error
      failure = error
    }
  }
  throw failure
}
