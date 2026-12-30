// Downloads the files of a Piper voice. This is the only part of the plugin that uses the network.
import { createHash, randomUUID } from 'node:crypto'
import { existsSync, lstatSync, mkdirSync, readdirSync, renameSync, rmSync } from 'node:fs'
import { open } from 'node:fs/promises'
import { join } from 'node:path'

/** One file of a voice: where it comes from, and what it must be. */
export type VoiceFile = { name: string; url: string; size: number; sha256: string }

export type Source = {
  /** The folder of the two files, at one fixed revision of the repository. */
  base: string
  /** The size in bytes and the SHA-256 of `<model>.onnx`. */
  onnx: [number, string]
  /** The same for `<model>.onnx.json`. */
  json: [number, string]
}

// Piper's own repository retrains voices under the same name. This revision is the last one whose six models
// are the files that were heard for this plugin. A later one has another Amy.
const PIPER = 'https://huggingface.co/rhasspy/piper-voices/resolve/e7229f7d33a10e145e109b886d661984201ac3c4'
const MEI = 'https://huggingface.co/VINUK/piper-gpl-revamped-voices/resolve/1dfd49923c527223c0eec74e37f23a93833bddf0'

/** The source of each model in the voice list. A test checks that the two lists have the same models. */
export const VOICE_SOURCES: Record<string, Source> = {
  'en_US-ryan-high': {
    base: `${PIPER}/en/en_US/ryan/high`,
    onnx: [120786792, 'b3990d7606e183ec8dbfba70a4607074f162de1a0c412e0180d1ff60bb154eca'],
    json: [4166, 'c6d3b98f08315cb4bebf0d49d50fc4ff491b503c64b940cd3d5ca28543b48011']
  },
  'en_US-lessac-high': {
    base: `${PIPER}/en/en_US/lessac/high`,
    onnx: [113895201, '4cabf7c3a638017137f34a1516522032d4fe3f38228a843cc9b764ddcbcd9e09'],
    json: [4883, 'db42b97d9859f257bc1561b8ed980e7fb2398402050a74ddd6cbec931a92412f']
  },
  'en_US-ljspeech-high': {
    base: `${PIPER}/en/en_US/ljspeech/high`,
    onnx: [114199011, '5d4f08ba6a2a48c44592eed3ce56bf85e9de3dd4e20df90541ae68a8310c029a'],
    json: [4970, '7e1f4634af596d83cca997fb7a931ba80b70f8a316a2655ee69c55365e0ace14']
  },
  'en_GB-cori-high': {
    base: `${PIPER}/en/en_GB/cori/high`,
    onnx: [114219352, '470b4dd634c98f8a4850d7626ffc3dfc90774628eeef6605a6dd8f88f30a5903'],
    json: [4963, '9e7fb5b5671612c22f3c81cbe46c1ae87b031a4632bcb509e499dad6f1e2adec']
  },
  'en_US-mei-high': {
    // The folder has this spelling in the repository.
    base: `${MEI}/en/en_US/mei/high_extened`,
    onnx: [129090940, 'd44b3ae5448f3032f5aee17bb8c187239133e7865161dc0d8f0d8f852d549832'],
    json: [5036, 'b46f3f2b03e91b0d2a623256959b0c79f4e1bdcdf443f19092778a535e0b7d9a']
  },
  'en_US-lessac-medium': {
    base: `${PIPER}/en/en_US/lessac/medium`,
    onnx: [63201294, '5efe09e69902187827af646e1a6e9d269dee769f9877d17b16b1b46eeaaf019f'],
    json: [4885, 'efe19c417bed055f2d69908248c6ba650fa135bc868b0e6abb3da181dab690a0']
  },
  'en_US-amy-medium': {
    base: `${PIPER}/en/en_US/amy/medium`,
    onnx: [63201294, 'b3a6e47b57b8c7fbe6a0ce2518161a50f59a9cdd8a50835c02cb02bdd6206c18'],
    json: [4882, '95a23eb4d42909d38df73bb9ac7f45f597dbfcde2d1bf9526fdeaf5466977d77']
  }
}

/**
 * A download that failed. A final failure stays the same at a new try, such as a file that is not the checked one.
 * The worker then does not try again until it starts again.
 */
export class DownloadError extends Error {
  readonly final: boolean
  constructor(message: string, final = false) {
    super(message)
    this.name = 'DownloadError'
    this.final = final
  }
}

/** The two files of a model. The small settings file comes first, so a wrong source fails before the big download. */
export function filesOf(model: string, sources: Record<string, Source> = VOICE_SOURCES): VoiceFile[] {
  // An own key only, as for the voice list.
  if (!Object.hasOwn(sources, model)) throw new DownloadError(`the plugin has no source for ${model}`, true)
  const { base, onnx, json } = sources[model]
  return [
    { name: `${model}.onnx.json`, url: `${base}/${model}.onnx.json`, size: json[0], sha256: json[1] },
    { name: `${model}.onnx`, url: `${base}/${model}.onnx`, size: onnx[0], sha256: onnx[1] }
  ]
}

/** The download size of a model in MB, for the texts that the person reads. */
export function megabytes(model: string): number {
  return Math.round(filesOf(model).reduce((sum, file) => sum + file.size, 0) / 1_000_000)
}

type Fetch = (url: string, init: { signal: AbortSignal; redirect: 'follow' }) => Promise<{ ok: boolean; status: number; body: AsyncIterable<Uint8Array> | null }>

export type DownloadOptions = {
  /** Tests set it, to stay off the network. */
  fetch?: Fetch
  /** Stops the download, for example when the worker stops. */
  signal?: AbortSignal
  /** A download that gets no data for this long stops. */
  stallMs?: number
  /** Tests set it, to use small files. */
  sources?: Record<string, Source>
}

const STALL_MS = 60_000
const PART_NAME = /^\.[A-Za-z0-9_-]+\.onnx(\.json)?\.[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.part$/
// A download writes at least once in each stall time, so a part file of this age belongs to no download.
const STALE_PART_MS = 10 * STALL_MS

/**
 * Downloads one file into the folder. The data goes to a part file first. The file gets its real name only
 * when its size and its SHA-256 are the expected ones, so a file with a voice's name is always a whole, checked file.
 */
export async function downloadFile(file: VoiceFile, dir: string, options: DownloadOptions = {}): Promise<void> {
  const fetcher = options.fetch ?? (globalThis.fetch as unknown as Fetch | undefined)
  if (typeof fetcher !== 'function') throw new DownloadError('this Orca cannot download: its Node.js has no fetch', true)
  const stallMs = options.stallMs ?? STALL_MS
  const abort = new AbortController()
  const stop = () => abort.abort(new DownloadError('the download was stopped'))
  if (options.signal?.aborted) stop()
  options.signal?.addEventListener('abort', stop, { once: true })
  let timer: ReturnType<typeof setTimeout> | undefined
  const alive = () => {
    clearTimeout(timer)
    timer = setTimeout(() => abort.abort(new DownloadError(`no data for ${Math.round(stallMs / 1000)} seconds`)), stallMs)
  }
  const part = join(dir, `.${file.name}.${randomUUID()}.part`)
  let handle: Awaited<ReturnType<typeof open>> | undefined
  try {
    if (abort.signal.aborted) throw abort.signal.reason
    alive()
    // No header and no cookie: the request says nothing but the address of the file.
    const response = await fetcher(file.url, { signal: abort.signal, redirect: 'follow' })
    if (!response.ok || !response.body) throw new DownloadError(`the server answered ${response.status}`)
    // "wx": the random name must be new. It never follows a link that someone put there.
    handle = await open(part, 'wx')
    const hash = createHash('sha256')
    let received = 0
    for await (const chunk of response.body) {
      alive()
      received += chunk.byteLength
      // Stops at once, so a wrong source cannot fill the disk.
      if (received > file.size) throw new DownloadError(`${file.name} is bigger than the checked file, so it is not kept`, true)
      hash.update(chunk)
      await handle.write(chunk)
    }
    await handle.close()
    handle = undefined
    if (abort.signal.aborted) throw abort.signal.reason
    if (received !== file.size || hash.digest('hex') !== file.sha256) {
      throw new DownloadError(`${file.name} is not the checked file, so it is not kept`, true)
    }
    renameSync(part, join(dir, file.name))
  } catch (error) {
    // The reason of a stop is clearer than the error that the stop caused in the stream.
    const reason = abort.signal.aborted ? abort.signal.reason : error
    if (reason instanceof DownloadError) throw reason
    // fetch says only "fetch failed". Its cause has the reason, such as a host name that was not found.
    const inner = (reason as { cause?: unknown } | null)?.cause
    const cause = inner instanceof Error ? `: ${inner.message}` : ''
    throw new DownloadError(`${reason instanceof Error ? reason.message : String(reason)}${cause}`)
  } finally {
    clearTimeout(timer)
    options.signal?.removeEventListener('abort', stop)
    // Ends a connection that still sends, for example after a file that was too big.
    if (!abort.signal.aborted) abort.abort()
    await handle?.close().catch(() => {})
    rmSync(part, { force: true })
  }
}

/**
 * Downloads the files that the model lacks in the folder. A file that is there is never replaced,
 * so a voice that the person installed stays as it is.
 */
export async function downloadVoice(model: string, dir: string, options: DownloadOptions = {}): Promise<void> {
  const files = filesOf(model, options.sources)
  mkdirSync(dir, { recursive: true })
  for (const file of files) {
    if (!existsSync(join(dir, file.name))) await downloadFile(file, dir, options)
  }
}

/**
 * Why no voice can be downloaded on this machine now, or null. Without Piper no voice can speak.
 * It is asked each time, because the person can install Piper while the worker runs.
 */
export function downloadBlocker(piper: string): string | null {
  return existsSync(piper) ? null : 'Piper is not installed on this machine'
}

/** The download that the worker uses: into one folder, and only on a machine that has Piper. */
export function createDownloader(dir: string, piper: string, options: Omit<DownloadOptions, 'signal'> = {}) {
  return (model: string, signal: AbortSignal): Promise<void> => {
    const blocked = downloadBlocker(piper)
    if (blocked) return Promise.reject(new DownloadError(blocked))
    return downloadVoice(model, dir, { ...options, signal })
  }
}

/**
 * Removes part files left behind when a worker was killed during a download.
 * Only this user's files, and only ones too old to belong to a download that runs. Returns how many it removed.
 */
export function removeStaleParts(dir: string, now = Date.now()): number {
  let names: string[]
  try {
    names = readdirSync(dir)
  } catch {
    return 0
  }
  const uid = process.getuid?.()
  let removed = 0
  for (const name of names) {
    if (!PART_NAME.test(name)) continue
    const path = join(dir, name)
    try {
      const stat = lstatSync(path)
      if (!stat.isFile() || (uid !== undefined && stat.uid !== uid) || now - stat.mtimeMs < STALE_PART_MS) continue
      rmSync(path)
      removed += 1
    } catch {
      // Gone already, or not ours to remove: neither is worth more than skipping.
    }
  }
  return removed
}
