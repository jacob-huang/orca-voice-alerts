import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, assert, test } from 'orca/testing'
import { findTranscript, lastMessageIn, readTurnRecord, runningSubAgents } from './transcript'

const SESSION = '0bc86ce1-018e-4a04-b22c-4e7fbde88bcb'
const dirs: string[] = []
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

/** A folder laid out the way Claude Code keeps sessions: projects/<project>/<session>.jsonl. */
function claudeHome(lines: unknown[], project = '-home-me-orca') {
  const dir = mkdtempSync(join(tmpdir(), 'voice-alerts-transcript-'))
  dirs.push(dir)
  mkdirSync(join(dir, 'projects', 'another-project'), { recursive: true })
  mkdirSync(join(dir, 'projects', project), { recursive: true })
  const path = join(dir, 'projects', project, `${SESSION}.jsonl`)
  writeFileSync(path, lines.map((line) => (typeof line === 'string' ? line : JSON.stringify(line))).join('\n') + '\n')
  return { dir, path }
}

const prompt = (text: string) => ({ type: 'user', isSidechain: false, message: { role: 'user', content: text } })
const said = (id: string, stop: string | null, ...content: unknown[]) => ({ type: 'assistant', isSidechain: false, message: { id, role: 'assistant', stop_reason: stop, content } })
const text = (value: string) => ({ type: 'text', text: value })
const thinking = { type: 'thinking', thinking: 'private reasoning' }
const toolUse = { type: 'tool_use', id: 't1', name: 'Bash', input: { command: 'cat secrets.env' } }
const toolResult = { type: 'user', isSidechain: false, message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 't1', content: 'TOKEN=abc' }] } }
const lines = (...rows: unknown[]) => rows.map((row) => JSON.stringify(row))

test('the message that ended the last turn is read, without its thinking', () => {
  const rows = lines(prompt('Draft it'), said('m1', 'tool_use', toolUse), toolResult, said('m2', 'end_turn', thinking), said('m2', 'end_turn', text('Drafted the brief. More.')), { type: 'attachment' })
  assert.equal(lastMessageIn(rows), 'Drafted the brief. More.')
})

test('a message in several parts is read in order', () => {
  const rows = lines(prompt('Go'), said('m2', 'end_turn', text('First part.')), said('m2', 'end_turn', text('Second part.')))
  assert.equal(lastMessageIn(rows), 'First part.\n\nSecond part.')
})

test('a turn that still runs, or a new prompt, means no message: an earlier turn is never read', () => {
  const ended = [prompt('Draft it'), said('m1', 'end_turn', text('Drafted the brief.'))]
  assert.equal(lastMessageIn(lines(...ended, prompt('<task-notification>'))), undefined)
  assert.equal(lastMessageIn(lines(...ended, prompt('Next'), said('m3', 'tool_use', text('Let me look.')), said('m3', 'tool_use', toolUse))), undefined)
  assert.equal(lastMessageIn(lines(...ended, prompt('Next'), said('m3', 'tool_use', toolUse), toolResult)), undefined)
  assert.equal(lastMessageIn(lines(prompt('Draft it'), said('m0', 'end_turn', text('Older.')), said('m1', 'end_turn', thinking))), undefined)
  assert.equal(lastMessageIn([]), undefined)
})

test('records of sub-agents, notes and broken lines are passed over', () => {
  const rows = [
    ...lines(prompt('Draft it'), said('m1', 'end_turn', text('Drafted the brief.'))),
    JSON.stringify({ ...said('s1', 'tool_use', toolUse), isSidechain: true }),
    JSON.stringify({ ...prompt('a note from the harness'), isMeta: true }),
    '{"type":"assistant","message":{"content":[{"type":"te',
    ''
  ]
  assert.equal(lastMessageIn(rows), 'Drafted the brief.')
})

test('tool input and tool output are never taken as the message', () => {
  const rows = lines(prompt('Go'), said('m1', 'end_turn', toolUse), toolResult)
  assert.equal(lastMessageIn(rows), undefined)
  assert.equal(lastMessageIn(lines(prompt('Go'), said('m1', 'end_turn', toolUse))), undefined)
})

test('the transcript is found by its session id, and the path Orca knows is used when it names the session', async () => {
  const { dir, path } = claudeHome([prompt('Go')])
  assert.equal(await findTranscript(SESSION, undefined, dir), path)
  assert.equal(await findTranscript(SESSION, path, join(dir, 'nowhere')), path)
  assert.equal(await findTranscript(SESSION, join(dir, 'projects', 'another-project', 'other.jsonl'), dir), path)
  assert.equal(await findTranscript('1bc86ce1-018e-4a04-b22c-4e7fbde88bcb', undefined, dir), null)
  assert.equal(await findTranscript('../../etc/passwd', undefined, dir), null)
  assert.equal(await findTranscript(SESSION, undefined, join(dir, 'nowhere')), null)
})

test('sub-agents count as running until they are marked finished', async () => {
  const { dir, path } = claudeHome([prompt('Go'), said('m1', 'end_turn', text('Started two reviews.'))])
  assert.equal(await runningSubAgents(path), 0)
  const subagents = join(path.replace(/\.jsonl$/, ''), 'subagents')
  mkdirSync(subagents, { recursive: true })
  writeFileSync(join(subagents, 'agent-a1.meta.json'), JSON.stringify({ description: 'Review pricing', finished: true }))
  writeFileSync(join(subagents, 'agent-a2.meta.json'), JSON.stringify({ description: 'Review legal' }))
  writeFileSync(join(subagents, 'agent-a3.meta.json'), JSON.stringify({ description: 'Review design', finished: false }))
  writeFileSync(join(subagents, 'agent-a4.meta.json'), '{"descr')
  writeFileSync(join(subagents, 'agent-a2.jsonl'), '{}\n')
  assert.equal(await runningSubAgents(path), 2)
  assert.deepEqual(await readTurnRecord(SESSION, undefined, dir), { lastMessage: 'Started two reviews.', running: 2 })
})

test('no transcript gives no record, and one without sub-agents gives no count', async () => {
  const { dir } = claudeHome([prompt('Go'), said('m1', 'end_turn', text('All done here.'))])
  assert.deepEqual(await readTurnRecord(SESSION, undefined, dir), { lastMessage: 'All done here.', running: undefined })
  assert.equal(await readTurnRecord('1bc86ce1-018e-4a04-b22c-4e7fbde88bcb', undefined, dir), null)
  assert.equal(await readTurnRecord('not-a-session', undefined, dir), null)
})

test('only the end of a long transcript is read, and the cut line is dropped', async () => {
  const filler = said('m0', 'tool_use', text('x'.repeat(700_000)))
  const { dir } = claudeHome([prompt('Go'), filler, filler, said('m9', 'end_turn', text('The long job is done.'))])
  assert.equal((await readTurnRecord(SESSION, undefined, dir))?.lastMessage, 'The long job is done.')
})
