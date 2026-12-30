// The downloads here get their data from a stand-in for fetch, so no test uses the network.
import { createHash } from 'node:crypto'
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, assert, test } from 'orca/testing'
import { DownloadError, VOICE_SOURCES, createDownloader, downloadFile, downloadVoice, filesOf, megabytes, removeStaleParts, type DownloadOptions, type Source, type VoiceFile } from './download'
import { PIPER_VOICES } from './speaker'

const dirs: string[] = []
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})
const folder = () => {
  const dir = mkdtempSync(join(tmpdir(), 'voice-alerts-test-'))
  dirs.push(dir)
  return dir
}

const sha256 = (data: Buffer) => createHash('sha256').update(data).digest('hex')
const fileOf = (name: string, data: Buffer): VoiceFile => ({ name, url: `https://example.test/${name}`, size: data.length, sha256: sha256(data) })

type Served = Buffer | { status: number } | { first: Buffer; thenHang: true }

/** Stands in for fetch: serves each address from memory, in two chunks, and records what was asked. */
function serve(served: Record<string, Served>) {
  const asked: string[] = []
  const fetch: NonNullable<DownloadOptions['fetch']> = async (url, { signal }) => {
    asked.push(url)
    const entry = served[url]
    if (!entry) return { ok: false, status: 404, body: null }
    if (!Buffer.isBuffer(entry) && 'status' in entry) return { ok: false, status: entry.status, body: null }
    async function* body() {
      if (Buffer.isBuffer(entry)) {
        const half = Math.ceil(entry.length / 2)
        yield entry.subarray(0, half)
        yield entry.subarray(half)
        return
      }
      yield (entry as { first: Buffer }).first
      // No more data, as from a connection that died: only a stop ends this.
      await new Promise((_, reject) => {
        if (signal.aborted) return reject(signal.reason)
        signal.addEventListener('abort', () => reject(signal.reason), { once: true })
      })
    }
    return { ok: true, status: 200, body: body() }
  }
  return { fetch, asked }
}

const failure = async (run: Promise<void>): Promise<DownloadError> => {
  try {
    await run
  } catch (error) {
    assert.ok(error instanceof DownloadError, `not a DownloadError: ${String(error)}`)
    return error as DownloadError
  }
  return assert.fail('the download did not fail')
}

test('each model in the voice list has a source at a fixed revision, with a size and a SHA-256', () => {
  assert.deepEqual(Object.keys(VOICE_SOURCES).sort(), Object.values(PIPER_VOICES).sort())
  for (const model of Object.values(PIPER_VOICES)) {
    const [settings, onnx] = filesOf(model)
    // The small file first: a wrong source then fails before the big download.
    assert.equal(settings.name, `${model}.onnx.json`)
    assert.equal(onnx.name, `${model}.onnx`)
    for (const file of [settings, onnx]) {
      // A revision of 40 hex digits, not a branch: a change in the repository cannot reach a machine.
      assert.match(file.url, /^https:\/\/huggingface\.co\/[\w.-]+\/[\w.-]+\/resolve\/[0-9a-f]{40}\/[\w./-]+$/)
      assert.ok(file.url.endsWith(`/${file.name}`))
      assert.match(file.sha256, /^[0-9a-f]{64}$/)
      assert.ok(Number.isInteger(file.size) && file.size > 0)
    }
    assert.ok(onnx.size > 50_000_000 && settings.size < 100_000)
    assert.ok(megabytes(model) >= 63 && megabytes(model) <= 129)
  }
  // A model that the list does not have is never asked for, also not one with the name of a built-in property.
  assert.throws(() => filesOf('en_US-nobody-high'), (error) => error instanceof DownloadError && error.final)
  assert.throws(() => filesOf('toString'), (error) => error instanceof DownloadError && error.final)
})

test('a file gets its name only when its size and its SHA-256 are the checked ones', async () => {
  const dir = folder()
  const data = Buffer.from('the model, as it was checked')
  const good = fileOf('en_US-test-high.onnx', data)
  const { fetch, asked } = serve({ [good.url]: data })
  await downloadFile(good, dir, { fetch })
  assert.deepEqual(readFileSync(join(dir, good.name)), data)
  assert.deepEqual(asked, [good.url])
  // Only the file is left: the part file is gone.
  assert.deepEqual(readdirSync(dir), [good.name])

  const other = folder()
  // The same size, but another content.
  const changed = await failure(downloadFile({ ...good, sha256: sha256(Buffer.from('x')) }, other, { fetch }))
  assert.equal(changed.final, true)
  assert.match(changed.message, /not the checked file/)
  const short = await failure(downloadFile({ ...good, size: data.length + 1 }, other, { fetch }))
  assert.equal(short.final, true)
  // A file that is too big stops at once, so a wrong source cannot fill the disk.
  const big = await failure(downloadFile({ ...good, size: 3 }, other, { fetch }))
  assert.equal(big.final, true)
  assert.match(big.message, /bigger than the checked file/)
  assert.deepEqual(readdirSync(other), [])
})

test('a server error, a stop and a connection with no data leave nothing behind, and can be tried again', async () => {
  const dir = folder()
  const data = Buffer.from('some data')
  const file = fileOf('en_US-test-high.onnx', data)

  const refused = await failure(downloadFile(file, dir, { fetch: serve({ [file.url]: { status: 503 } }).fetch }))
  assert.equal(refused.final, false)
  assert.match(refused.message, /503/)

  const offline = await failure(downloadFile(file, dir, { fetch: async () => Promise.reject(new Error('getaddrinfo ENOTFOUND')) }))
  assert.equal(offline.final, false)
  assert.match(offline.message, /ENOTFOUND/)

  const hanging = serve({ [file.url]: { first: data.subarray(0, 4), thenHang: true } })
  const stalled = await failure(downloadFile(file, dir, { fetch: hanging.fetch, stallMs: 20 }))
  assert.equal(stalled.final, false)
  assert.match(stalled.message, /no data/)

  const stop = new AbortController()
  const running = downloadFile(file, dir, { fetch: hanging.fetch, signal: stop.signal })
  setTimeout(() => stop.abort(), 10)
  const stopped = await failure(running)
  assert.equal(stopped.final, false)
  assert.match(stopped.message, /stopped/)

  const never = new AbortController()
  never.abort()
  await failure(downloadFile(file, dir, { fetch: hanging.fetch, signal: never.signal }))
  assert.deepEqual(readdirSync(dir), [])
})

test('a voice gets only the files that it lacks, and a file that is there is never replaced', async () => {
  const dir = join(folder(), 'voices')
  const settings = Buffer.from('{"audio":{"sample_rate":22050}}')
  const onnx = Buffer.from('a model')
  const sources: Record<string, Source> = {
    'en_US-test-high': { base: 'https://example.test/v', onnx: [onnx.length, sha256(onnx)], json: [settings.length, sha256(settings)] }
  }
  const both = { 'https://example.test/v/en_US-test-high.onnx.json': settings, 'https://example.test/v/en_US-test-high.onnx': onnx }
  const first = serve(both)
  // The folder does not exist yet.
  await downloadVoice('en_US-test-high', dir, { fetch: first.fetch, sources })
  assert.deepEqual(first.asked, Object.keys(both))
  assert.deepEqual(readdirSync(dir).sort(), ['en_US-test-high.onnx', 'en_US-test-high.onnx.json'])

  // The person's own settings file stays, also when it is not the checked one.
  writeFileSync(join(dir, 'en_US-test-high.onnx.json'), 'mine')
  rmSync(join(dir, 'en_US-test-high.onnx'))
  const second = serve(both)
  await downloadVoice('en_US-test-high', dir, { fetch: second.fetch, sources })
  assert.deepEqual(second.asked, ['https://example.test/v/en_US-test-high.onnx'])
  assert.equal(readFileSync(join(dir, 'en_US-test-high.onnx.json'), 'utf8'), 'mine')

  const third = serve(both)
  await downloadVoice('en_US-test-high', dir, { fetch: third.fetch, sources })
  assert.deepEqual(third.asked, [])

  // A settings file that fails stops the voice before its big file is asked for.
  const empty = join(folder(), 'voices')
  const broken = serve({ ...both, 'https://example.test/v/en_US-test-high.onnx.json': Buffer.from('{"audio":{"sample_rate":44100}}') })
  await failure(downloadVoice('en_US-test-high', empty, { fetch: broken.fetch, sources }))
  assert.deepEqual(broken.asked, ['https://example.test/v/en_US-test-high.onnx.json'])
  assert.deepEqual(readdirSync(empty), [])
})

test('a machine without Piper downloads no voice', async () => {
  const dir = folder()
  const { fetch, asked } = serve({})
  const download = createDownloader(join(dir, 'voices'), join(dir, 'no-piper'), { fetch })
  const error = await failure(download('en_US-ryan-high', new AbortController().signal))
  // Not final: the person can install Piper while the worker runs.
  assert.equal(error.final, false)
  assert.match(error.message, /Piper is not installed/)
  assert.deepEqual(asked, [])
  assert.equal(existsSync(join(dir, 'voices')), false)

  // With Piper there, the download is asked for. The stand-in has no file, so it fails in a way that can be tried again.
  writeFileSync(join(dir, 'piper'), '')
  const withPiper = createDownloader(join(dir, 'voices'), join(dir, 'piper'), { fetch })
  assert.equal((await failure(withPiper('en_US-ryan-high', new AbortController().signal))).final, false)
  assert.equal(asked.length, 1)
})

test('leftover part files are removed once too old to belong to a download, and nothing else is', () => {
  const dir = folder()
  const now = Date.now()
  const old = new Date(now - 11 * 60_000)
  const part = (name: string, date?: Date) => {
    writeFileSync(join(dir, name), 'x')
    if (date) utimesSync(join(dir, name), date, date)
  }
  part('.en_US-mei-high.onnx.3f2b8c1e-0000-4000-8000-000000000001.part', old)
  part('.en_US-mei-high.onnx.json.3f2b8c1e-0000-4000-8000-000000000002.part', old)
  // A download that runs now.
  part('.en_US-ryan-high.onnx.3f2b8c1e-0000-4000-8000-000000000003.part')
  // Not the plugin's files.
  part('en_US-ryan-high.onnx', old)
  part('.other.part', old)
  assert.equal(removeStaleParts(dir, now), 2)
  assert.deepEqual(readdirSync(dir).sort(), ['.en_US-ryan-high.onnx.3f2b8c1e-0000-4000-8000-000000000003.part', '.other.part', 'en_US-ryan-high.onnx'])
  assert.equal(removeStaleParts(join(dir, 'absent'), now), 0)
})
