// Reads what a Claude agent itself recorded about its turn: its last message, and its sub-agents that still run.
// Orca saves its status store minutes late, and this record is there when the turn ends. Claude Code's files
// are its own and undocumented: anything unexpected here must cost only the extra detail, never the alert.
import { existsSync } from 'node:fs'
import { open, readFile, readdir } from 'node:fs/promises'
import { homedir } from 'node:os'
import { basename, join } from 'node:path'

export type TurnRecord = {
  /** The message that ended the agent's turn. Absent while the turn still runs. */
  lastMessage?: string
  /** How many of its sub-agents are not finished. Absent when none are, or when it is not known. */
  running?: number
}

/** Enough for a long final message, without reading a whole conversation. */
const TAIL_BYTES = 1024 * 1024

/** Session ids become part of a path, so only the form Claude gives them is accepted. */
const isSessionId = (value: string) => /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value)

/** Where Claude Code keeps its sessions. */
export function claudeDir(home = homedir()): string {
  return process.env.CLAUDE_CONFIG_DIR || join(home, '.claude')
}

/** The transcript of a session: the path Orca recorded when it names this session, else the one under Claude's projects. */
export async function findTranscript(sessionId: string, hint?: string, dir = claudeDir()): Promise<string | null> {
  if (!isSessionId(sessionId)) return null
  const name = `${sessionId}.jsonl`
  if (hint && basename(hint) === name && existsSync(hint)) return hint
  const projects = join(dir, 'projects')
  for (const project of await readdir(projects).catch(() => [] as string[])) {
    const path = join(projects, project, name)
    if (existsSync(path)) return path
  }
  return null
}

async function readTail(path: string): Promise<string> {
  const file = await open(path, 'r')
  try {
    const { size } = await file.stat()
    const length = Math.min(size, TAIL_BYTES)
    const buffer = Buffer.alloc(length)
    await file.read(buffer, 0, length, size - length)
    const text = buffer.toString('utf8')
    // A tail starts inside a line, which is not a whole record.
    return length < size ? text.slice(text.indexOf('\n') + 1) : text
  } finally {
    await file.close()
  }
}

type Row = {
  type?: unknown
  isSidechain?: unknown
  isMeta?: unknown
  message?: { id?: unknown; stop_reason?: unknown; content?: unknown }
}

/**
 * The message that ended the last turn, from the lines of a transcript. Undefined when the last thing the main
 * agent recorded is anything else: a tool call, a tool result or a new prompt mean that message is from an earlier turn.
 */
export function lastMessageIn(lines: string[]): string | undefined {
  const texts: string[] = []
  let messageId: unknown
  for (let index = lines.length - 1; index >= 0; index -= 1) {
    let row: Row
    try {
      row = JSON.parse(lines[index])
    } catch {
      continue
    }
    // Sub-agents write to their own files, but a record marked as theirs is never the main agent speaking.
    if (!row || typeof row !== 'object' || row.isSidechain === true || row.isMeta === true) continue
    if (row.type !== 'assistant' && row.type !== 'user') continue
    if (row.type === 'user' || row.message?.stop_reason !== 'end_turn') break
    // One message is recorded as one row for each of its parts.
    if (messageId !== undefined && row.message.id !== messageId) break
    messageId = row.message.id
    const content = row.message.content
    if (!Array.isArray(content)) continue
    for (const part of [...content].reverse()) {
      if (part?.type === 'text' && typeof part.text === 'string' && part.text.trim()) texts.push(part.text)
    }
  }
  return texts.length ? texts.reverse().join('\n\n') : undefined
}

/** How many sub-agents of a session are not marked finished. Only that mark is read, never what they were asked. */
export async function runningSubAgents(transcriptPath: string): Promise<number> {
  const dir = join(transcriptPath.replace(/\.jsonl$/, ''), 'subagents')
  let running = 0
  for (const name of await readdir(dir).catch(() => [] as string[])) {
    if (!/^agent-.*\.meta\.json$/.test(name)) continue
    try {
      if (JSON.parse(await readFile(join(dir, name), 'utf8'))?.finished !== true) running += 1
    } catch {
      // A file that is half written says nothing either way.
    }
  }
  return running
}

export async function readTurnRecord(sessionId: string, hint?: string, dir?: string): Promise<TurnRecord | null> {
  const path = await findTranscript(sessionId, hint, dir)
  if (!path) return null
  const [lastMessage, running] = await Promise.all([
    readTail(path)
      .then((text) => lastMessageIn(text.split('\n')))
      .catch(() => undefined),
    runningSubAgents(path).catch(() => 0)
  ])
  return { lastMessage, running: running || undefined }
}
