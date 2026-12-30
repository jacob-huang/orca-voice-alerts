// Speaks one phrase at a time: speech-dispatcher would otherwise let a new message cut off the last.
import { execFile, type ChildProcess } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { existsSync, lstatSync, readdirSync, rmSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { basename, join } from 'node:path'

/**
 * The rate is -100..100 and the volume 0..100, as the settings give them. The name is a key of the voice list.
 * The device is the sound output that the player must use. Absent, the system's output plays.
 */
export type Voice = { rate: number; volume: number; name?: string; device?: string }

export type SpeechRunner = {
  speak: (text: string, voice: Voice, done: (error: Error | null) => void) => { cancel: () => void }
  cancelAll: () => void
}

const NORMAL_VOLUME = 100
// A value that is not a number counts as normal, so a bad setting cannot silence alerts.
const clampVolume = (volume: number) => (Number.isFinite(volume) ? Math.min(NORMAL_VOLUME, Math.max(0, volume)) : NORMAL_VOLUME)

/** Maps the 0..100 volume setting to the players' scale, where 1 is normal. */
export function playerVolume(volume: number): number {
  return Math.round(clampVolume(volume)) / 100
}

/** Maps the 0..100 volume setting to spd-say's -100..100, where 0 is normal. */
export function spdVolume(volume: number): number {
  return Math.round(clampVolume(volume)) - NORMAL_VOLUME
}

// At normal volume no option is passed, so speech sounds exactly as it did before the setting existed.
const isNormal = (volume: number) => clampVolume(volume) >= NORMAL_VOLUME

// Only guards against a hung process: nothing cuts a long message short, and mute stops one at any time.
const SPEAK_TIMEOUT_MS = 5 * 60_000

// Orca starts workers with a reduced environment. Without XDG_RUNTIME_DIR, spd-say starts its own
// speech-dispatcher that cannot reach the audio server, and then waits on it forever.
export function speechEnv(): NodeJS.ProcessEnv {
  const uid = process.getuid?.()
  const needsRuntimeDir = process.platform === 'linux' && !process.env.XDG_RUNTIME_DIR && uid !== undefined
  return { ...process.env, ...(needsRuntimeDir ? { XDG_RUNTIME_DIR: `/run/user/${uid}` } : {}) }
}

// Piper runs its voices on onnxruntime, whose Linux builds (1.31.1 and 1.32.0 seen) queue Microsoft telemetry on each run:
// a device id, the program's path, the CPU and the OS. This switch stops it, so speech stays on the machine.
export function piperEnv(): NodeJS.ProcessEnv {
  return { ...process.env, ORT_DISABLE_TELEMETRY: '1' }
}

/** Whether a program is on the PATH that the players are started with. */
export function onPath(name: string, path = process.env.PATH || '/usr/bin:/bin'): boolean {
  return path.split(':').some((dir) => dir !== '' && existsSync(join(dir, name)))
}

/**
 * Why Piper's sound cannot be played on this machine, with the fix, or null. It is a system package,
 * which needs root to install, so the plugin only says what to run.
 */
export function playerProblem(platform: NodeJS.Platform = process.platform, find: (name: string) => boolean = onPath): string | null {
  // macOS has afplay.
  if (platform === 'darwin' || find('pw-play')) return null
  const heard = find('spd-say') ? 'The system voice speaks.' : 'No alert can be heard.'
  return `pw-play is not installed, so Piper cannot play. ${heard} On Debian or Ubuntu, run: sudo apt install pipewire-bin, then log out and in again`
}

export function createSpdSay(bin = 'spd-say'): SpeechRunner {
  return {
    speak(text, { rate, volume }, done) {
      // execFile runs no shell, and every phrase starts with a word, so a name cannot become a flag.
      const volumeArgs = isNormal(volume) ? [] : ['-i', String(spdVolume(volume))]
      const child: ChildProcess = execFile(
        bin,
        ['--wait', '--rate', String(rate), ...volumeArgs, text],
        { timeout: SPEAK_TIMEOUT_MS, env: speechEnv() },
        (error) => done(error)
      )
      return { cancel: () => child.kill() }
    },
    cancelAll() {
      // Killing the client leaves queued audio playing; only this stops it.
      execFile(bin, ['--cancel'], { env: speechEnv() }, () => {})
    }
  }
}

export const spdSay: SpeechRunner = createSpdSay()

export const PIPER_HOME = join(homedir(), '.local/share/piper')
export const PIPER_BIN = join(PIPER_HOME, 'venv/bin/piper')
export const VOICES_DIR = join(PIPER_HOME, 'voices')

/** The Piper voices a person can choose, by the key of the Voice setting. `download.ts` has the source of each model. */
export const PIPER_VOICES: Record<string, string> = {
  ryan: 'en_US-ryan-high',
  'lessac-high': 'en_US-lessac-high',
  ljspeech: 'en_US-ljspeech-high',
  cori: 'en_GB-cori-high',
  // Not from Piper's own list: it comes from its maker's repository.
  mei: 'en_US-mei-high',
  lessac: 'en_US-lessac-medium',
  amy: 'en_US-amy-medium'
}
export const DEFAULT_VOICE = 'ryan'
/** The key that chooses the system voice, with no Piper at all. */
export const SYSTEM_VOICE = 'system'

/** The model of a voice. A name that is not in the list counts as the default, so a bad setting cannot silence alerts. */
export function modelName(name: string | undefined): string {
  // An own key only: a name such as "toString" must not find something on the object's prototype.
  const known = name !== undefined && Object.hasOwn(PIPER_VOICES, name)
  return PIPER_VOICES[known ? name : DEFAULT_VOICE]
}

/** The model file of a voice. */
export function modelFor(name: string | undefined, dir = VOICES_DIR): string {
  return join(dir, `${modelName(name)}.onnx`)
}

/**
 * The model file that the chosen voice needs and this machine lacks, or null. Voices are downloaded
 * on each machine, so a voice that a release adds is missing wherever only the plugin was updated.
 */
export function missingModel(name: string | undefined, dir?: string): string | null {
  if (name === SYSTEM_VOICE) return null
  const model = modelFor(name, dir)
  // Piper needs the model and the settings file beside it. A download that stopped halfway leaves one without the other.
  const missing = [model, `${model}.json`].find((file) => !existsSync(file))
  return missing ? basename(missing) : null
}

/** Maps the -100..100 rate setting to Piper's length scale, where bigger is slower. */
export function lengthScale(rate: number): number {
  return Math.round((1 - rate / 200) * 100) / 100
}

const WAV_NAME = /^voice-alerts-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.wav$/
// Piper and the player each get SPEAK_TIMEOUT_MS, so no phrase still playing is older than this.
const STALE_WAV_MS = 2 * SPEAK_TIMEOUT_MS + 60_000

/**
 * Removes Piper files left behind when a worker was killed mid-phrase, before its cleanup could run.
 * Only this user's files, and only ones too old to be playing. Returns how many it removed.
 */
export function removeStaleWavs(dir = tmpdir(), now = Date.now()): number {
  let names: string[]
  try {
    names = readdirSync(dir)
  } catch {
    return 0
  }
  const uid = process.getuid?.()
  let removed = 0
  for (const name of names) {
    if (!WAV_NAME.test(name)) continue
    const path = join(dir, name)
    try {
      const stat = lstatSync(path)
      if (!stat.isFile() || (uid !== undefined && stat.uid !== uid) || now - stat.mtimeMs < STALE_WAV_MS) continue
      rmSync(path)
      removed += 1
    } catch {
      // Gone already, or not ours to remove: neither is worth more than skipping.
    }
  }
  return removed
}

/**
 * The model is one file, or a function that finds the file of the chosen voice.
 * The player's volume option: `-v` for afplay, `--volume` for pw-play.
 */
export function createPiper(
  player: string,
  bin = PIPER_BIN,
  model: string | ((name: string | undefined) => string) = modelFor,
  volumeFlag = '-v',
  /** The player's option that names a sound output. Absent when the player has none, as afplay. */
  targetFlag?: string
): SpeechRunner {
  return {
    speak(text, { rate, volume, name, device }, done) {
      const wav = join(tmpdir(), `voice-alerts-${randomUUID()}.wav`)
      let child: ChildProcess | null = null
      let cancelled = false
      const finish = (error: Error | null) => {
        rmSync(wav, { force: true })
        done(error)
      }
      child = execFile(
        bin,
        ['--model', typeof model === 'function' ? model(name) : model, '--length-scale', String(lengthScale(rate)), '--output_file', wav],
        { timeout: SPEAK_TIMEOUT_MS, env: piperEnv() },
        (error) => {
          if (error || cancelled) return finish(error)
          const volumeArgs = isNormal(volume) ? [] : [volumeFlag, String(playerVolume(volume))]
          // The name is the value of an option, so it cannot become a flag.
          const targetArgs = device && targetFlag ? [targetFlag, device] : []
          child = execFile(player, [...volumeArgs, ...targetArgs, wav], { timeout: SPEAK_TIMEOUT_MS, env: speechEnv() }, finish)
        }
      )
      // Reading from stdin keeps workspace names away from the argument list.
      child.stdin?.on('error', () => {})
      child.stdin?.end(text)
      return {
        cancel() {
          cancelled = true
          child?.kill()
        }
      }
    },
    cancelAll() {}
  }
}

/** Maps the -100..100 rate setting to words per minute for macOS say, around its usual 175. */
export function wordsPerMinute(rate: number): number {
  return Math.round(175 * (1 + rate / 200))
}

export function createMacSay(bin = '/usr/bin/say'): SpeechRunner {
  return {
    speak(text, { rate, volume }, done) {
      // say has no volume option, but reads the embedded command [[volm]]. It starts with "[", not "-".
      const spoken = isNormal(volume) ? text : `[[volm ${playerVolume(volume)}]] ${text}`
      // Every phrase starts with a word, so a name cannot become a flag. Killing say stops its audio.
      const child = execFile(bin, ['-r', String(wordsPerMinute(rate)), spoken], { timeout: SPEAK_TIMEOUT_MS }, (error) => done(error))
      return { cancel: () => child.kill() }
    },
    cancelAll() {}
  }
}

/** Absolute macOS paths, because Orca starts workers with a reduced environment. */
export function runnersFor(platform: NodeJS.Platform): {
  player: string
  volumeFlag: string
  /** Absent where the player cannot choose a sound output. */
  targetFlag?: string
  primary: SpeechRunner
  backup: SpeechRunner
} {
  const mac = platform === 'darwin'
  const player = mac ? '/usr/bin/afplay' : 'pw-play'
  const volumeFlag = mac ? '-v' : '--volume'
  // afplay always uses the system's output.
  const targetFlag = mac ? undefined : '--target'
  return {
    player,
    volumeFlag,
    targetFlag,
    primary: createPiper(player, PIPER_BIN, modelFor, volumeFlag, targetFlag),
    backup: mac ? createMacSay() : spdSay
  }
}

/**
 * Tries the preferred voice, then the backup, so a broken voice cannot silence an alert.
 * A person who chose the system voice gets the backup at once.
 */
export function withFallback(
  primary: SpeechRunner,
  backup: SpeechRunner,
  onFallback: (error: Error) => void
): SpeechRunner {
  return {
    speak(text, voice, done) {
      if (voice.name === SYSTEM_VOICE) return backup.speak(text, voice, done)
      let cancelled = false
      let active: { cancel: () => void } | null = null
      active = primary.speak(text, voice, (error) => {
        if (!error || cancelled) return done(error)
        onFallback(error)
        active = backup.speak(text, voice, done)
      })
      return {
        cancel() {
          cancelled = true
          active?.cancel()
        }
      }
    },
    cancelAll() {
      primary.cancelAll()
      backup.cancelAll()
    }
  }
}

export function createSpeaker(options: {
  runner: SpeechRunner
  /** Read before each phrase, so a changed setting applies to the next one. */
  voice: () => Voice | Promise<Voice>
  onError: (error: Error) => void
  maxQueued?: number
}) {
  const maxQueued = options.maxQueued ?? 4
  const queue: string[] = []
  let current: { cancel: () => void } | null = null
  let starting = false
  let generation = 0

  const next = async () => {
    if (current || starting) return
    const text = queue.shift()
    if (text === undefined) return
    starting = true
    const started = generation
    const voice = await Promise.resolve(options.voice()).catch((): Voice => ({ rate: 0, volume: NORMAL_VOLUME }))
    starting = false
    if (started !== generation) return void next()
    let finished = false
    const run = options.runner.speak(text, voice, (error) => {
      finished = true
      // A phrase stopped by stop() has no say in what the queue does next.
      if (started !== generation) return
      if (error) options.onError(error)
      current = null
      void next()
    })
    if (!finished) current = run
  }

  return {
    say(text: string): void {
      // Stale news is worse than missed news: when alerts pile up, keep the latest.
      if (queue.length >= maxQueued) queue.shift()
      queue.push(text)
      void next()
    },
    stop(): void {
      generation += 1
      queue.length = 0
      current?.cancel()
      current = null
      options.runner.cancelAll()
    }
  }
}
