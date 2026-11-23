import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { afterEach, assert, test } from 'orca/testing'
import { pickDetails, pickEntry, questionFrom, readDetails, statusDbPath, statusFilePath } from './details'

const dirs: string[] = []
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

const tempDir = () => {
  const dir = mkdtempSync(join(tmpdir(), 'voice-alerts-details-'))
  dirs.push(dir)
  return dir
}

/** A database laid out the way Orca 1.4.261 keeps it: one row per pane, keyed "entry", NUL, the pane key. */
function writeDb(path: string, entries: Record<string, unknown>) {
  const db = new DatabaseSync(path)
  db.exec('CREATE TABLE meta(key TEXT PRIMARY KEY, value TEXT NOT NULL)')
  db.exec('CREATE TABLE rows(key TEXT PRIMARY KEY, seq INTEGER NOT NULL, value TEXT NOT NULL)')
  const insert = db.prepare('INSERT INTO rows(key, seq, value) VALUES (?, ?, ?)')
  for (const [paneKey, entry] of Object.entries(entries)) insert.run(`entry\u0000${paneKey}`, 1, JSON.stringify(entry))
  db.close()
}

test('a row keyed with a space instead of NUL is not taken for the pane', async () => {
  const dir = tempDir()
  const path = join(dir, 'last-status.db')
  writeDb(path, {})
  const db = new DatabaseSync(path)
  db.prepare('INSERT INTO rows(key, seq, value) VALUES (?, 1, ?)').run('entry p1', JSON.stringify(entry('done', 'Wrong key.')))
  db.close()
  assert.equal(await readDetails('p1', { db: path, json: join(dir, 'none.json') }), null)
})

const entry = (state: string, message: string) => ({
  paneKey: 'p1',
  source: 'claude',
  receivedAt: 7,
  payload: { state, agentType: 'claude', lastAssistantMessage: message, mainAgent: { state } }
})

const file = (payload: unknown) => ({ entries: { p1: { receivedAt: 5, source: 'claude', payload } } })

test('reads the fields, whether the payload is an object or JSON text', () => {
  const payload = { state: 'done', agentType: 'codex', lastAssistantMessage: 'Fixed it.', toolName: 'Bash' }
  for (const form of [payload, JSON.stringify(payload)]) {
    const details = pickDetails(file(form), 'p1')!
    assert.equal(details.state, 'done')
    assert.equal(details.agentType, 'codex')
    assert.equal(details.lastMessage, 'Fixed it.')
    assert.equal(details.tool, 'Bash')
    assert.equal(details.receivedAt, 5)
  }
})

test('tool output is not treated as the agent speaking', () => {
  const details = pickDetails(file({ state: 'done', lastAssistantMessage: 'secret', lastAssistantMessageIsToolOutput: true }), 'p1')!
  assert.equal(details.lastMessage, undefined)
})

test('questions come from the prompt JSON', () => {
  assert.equal(questionFrom(JSON.stringify({ questions: [{ question: 'Which one?' }] })), 'Which one?')
  assert.equal(questionFrom('Plain text?'), 'Plain text?')
  assert.equal(questionFrom(JSON.stringify({ other: 1 })), undefined)
  assert.equal(questionFrom(undefined), undefined)
})

test('an unexpected file costs the details, never an exception', async () => {
  assert.equal(pickDetails(null, 'p1'), null)
  assert.equal(pickDetails({ entries: {} }, 'p1'), null)
  assert.equal(pickDetails({ entries: { p1: { payload: 'not json' } } }, 'p1'), null)
  assert.equal(pickDetails('nonsense', 'p1'), null)
  assert.equal(await readDetails('p1', { db: '/nonexistent/last-status.db', json: '/nonexistent/last-status.json' }), null)
  assert.equal(pickEntry(undefined), null)
})

test('the status paths follow the platform', () => {
  assert.equal(statusFilePath('linux', '/h'), '/h/.config/orca/agent-hooks/last-status.json')
  assert.equal(statusFilePath('darwin', '/h'), '/h/Library/Application Support/orca/agent-hooks/last-status.json')
  assert.equal(statusDbPath('linux', '/h'), '/h/.config/orca/agent-hooks/last-status.db')
  assert.equal(statusDbPath('darwin', '/h'), '/h/Library/Application Support/orca/agent-hooks/last-status.db')
})

test("reads a pane's entry from Orca's database", async () => {
  const dir = tempDir()
  const db = join(dir, 'last-status.db')
  writeDb(db, { p1: entry('done', 'Fixed it.'), p2: entry('blocked', 'Other pane.') })
  const details = (await readDetails('p1', { db, json: join(dir, 'none.json') }))!
  assert.equal(details.state, 'done')
  assert.equal(details.agentType, 'claude')
  assert.equal(details.lastMessage, 'Fixed it.')
  assert.equal(details.receivedAt, 7)
})

test('the database wins over a leftover JSON file, even when it has no row for the pane', async () => {
  const dir = tempDir()
  const db = join(dir, 'last-status.db')
  const json = join(dir, 'last-status.json')
  writeDb(db, { p2: entry('done', 'Other pane.') })
  writeFileSync(json, JSON.stringify({ entries: { p1: entry('done', 'Stale.') } }))
  assert.equal(await readDetails('p1', { db, json }), null)
})

test('without a database the JSON file of older Orca versions is read', async () => {
  const dir = tempDir()
  const json = join(dir, 'last-status.json')
  writeFileSync(json, JSON.stringify({ entries: { p1: entry('done', 'From the file.') } }))
  const errors: string[] = []
  const details = await readDetails('p1', { db: join(dir, 'last-status.db'), json, onError: (e) => errors.push(e.message) })
  assert.equal(details?.lastMessage, 'From the file.')
  assert.deepEqual(errors, [])
})

test('an unreadable database is reported and falls back to the JSON file', async () => {
  const dir = tempDir()
  const db = join(dir, 'last-status.db')
  const json = join(dir, 'last-status.json')
  writeFileSync(db, 'not a database')
  writeFileSync(json, JSON.stringify({ entries: { p1: entry('done', 'From the file.') } }))
  const errors: string[] = []
  const details = await readDetails('p1', { db, json, onError: (e) => errors.push(e.message) })
  assert.equal(details?.lastMessage, 'From the file.')
  assert.equal(errors.length, 1)
})

test('a database with another layout is reported, not thrown', async () => {
  const dir = tempDir()
  const path = join(dir, 'last-status.db')
  const db = new DatabaseSync(path)
  db.exec('CREATE TABLE status(pane TEXT, value TEXT)')
  db.close()
  const errors: string[] = []
  assert.equal(await readDetails('p1', { db: path, json: join(dir, 'none.json'), onError: (e) => errors.push(e.message) }), null)
  assert.match(errors[0] ?? '', /no such table/)
})

test("the agent's own session and transcript path come from the entry, not its payload", () => {
  const entry = { payload: { state: 'done' }, providerSession: { key: 'session_id', id: 's-1', transcriptPath: '/home/me/.claude/projects/p/s-1.jsonl' } }
  const details = pickEntry(entry)
  assert.equal(details?.sessionId, 's-1')
  assert.equal(details?.transcriptPath, '/home/me/.claude/projects/p/s-1.jsonl')
  assert.equal(pickEntry({ payload: { state: 'done' } })?.transcriptPath, undefined)
  assert.equal(pickEntry({ payload: { state: 'done' }, providerSession: 'odd' })?.sessionId, undefined)
})
