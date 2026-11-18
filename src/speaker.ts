// Speaks one phrase at a time: speech-dispatcher would otherwise let a new message cut off the last.
import { execFile, type ChildProcess } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { lstatSync, readdirSync, rmSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { join } from 'node:path'

/** The rate is -100..100 and the volume 0..100, as the settings give them. */
export type Voice = { rate: number; volume: number }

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
function speechEnv(): NodeJS.ProcessEnv {
  const uid = process.getuid?.()
  const needsRuntimeDir = process.platform === 'linux' && !process.env.XDG_RUNTIME_DIR && uid !== undefined
  return { ...process.env, ...(needsRuntimeDir ? { XDG_RUNTIME_DIR: `/run/user/${uid}` } : {}) }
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

const PIPER_HOME = join(homedir(), '.local/share/piper')
const PIPER_BIN = join(PIPER_HOME, 'venv/bin/piper')
const PIPER_MODEL = join(PIPER_HOME, 'voices/en_US-ryan-high.onnx')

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

/** The player's volume option: `-v` for afplay, `--volume` for pw-play. */
export function createPiper(player: string, bin = PIPER_BIN, model = PIPER_MODEL, volumeFlag = '-v'): SpeechRunner {
  return {
    speak(text, { rate, volume }, done) {
      const wav = join(tmpdir(), `voice-alerts-${randomUUID()}.wav`)
      let child: ChildProcess | null = null
      let cancelled = false
      const finish = (error: Error | null) => {
        rmSync(wav, { force: true })
        done(error)
      }
      child = execFile(
        bin,
        ['--model', model, '--length-scale', String(lengthScale(rate)), '--output_file', wav],
        { timeout: SPEAK_TIMEOUT_MS },
        (error) => {
          if (error || cancelled) return finish(error)
          const volumeArgs = isNormal(volume) ? [] : [volumeFlag, String(playerVolume(volume))]
          child = execFile(player, [...volumeArgs, wav], { timeout: SPEAK_TIMEOUT_MS, env: speechEnv() }, finish)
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
  primary: SpeechRunner
  backup: SpeechRunner
} {
  const mac = platform === 'darwin'
  const player = mac ? '/usr/bin/afplay' : 'pw-play'
  const volumeFlag = mac ? '-v' : '--volume'
  return {
    player,
    volumeFlag,
    primary: createPiper(player, PIPER_BIN, PIPER_MODEL, volumeFlag),
    backup: mac ? createMacSay() : spdSay
  }
}

/** Tries the preferred voice, then the backup, so a broken voice cannot silence an alert. */
export function withFallback(
  primary: SpeechRunner,
  backup: SpeechRunner,
  onFallback: (error: Error) => void
): SpeechRunner {
  return {
    speak(text, voice, done) {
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
