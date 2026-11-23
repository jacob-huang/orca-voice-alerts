// Reads what Orca knows about an agent beyond the status event. Orca's store is its own and undocumented:
// anything unexpected here must cost only the extra detail, never the alert.
// Orca 1.4.261 and later keep it in a SQLite database; earlier versions wrote a JSON file. Both are read.
import { existsSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'

export type AgentDetails = {
  state?: string
  receivedAt?: number
  agentType?: string
  lastMessage?: string
  question?: string
  tool?: string
  /** The agent's own session, and the transcript it keeps of it. */
  sessionId?: string
  transcriptPath?: string
  interrupted: boolean
  sessionBoundary: boolean
}

function agentHooksDir(platform: NodeJS.Platform, home: string): string {
  return platform === 'darwin'
    ? join(home, 'Library/Application Support/orca/agent-hooks')
    : join(home, '.config/orca/agent-hooks')
}

/** Where Orca before 1.4.261 wrote agent status. */
export function statusFilePath(platform: NodeJS.Platform, home = homedir()): string {
  return join(agentHooksDir(platform, home), 'last-status.json')
}

/** Where Orca 1.4.261 and later keep agent status. */
export function statusDbPath(platform: NodeJS.Platform, home = homedir()): string {
  return join(agentHooksDir(platform, home), 'last-status.db')
}

export function questionFrom(interactivePrompt: unknown): string | undefined {
  if (typeof interactivePrompt !== 'string' || !interactivePrompt.trim()) return undefined
  try {
    const parsed = JSON.parse(interactivePrompt)
    const question = parsed?.questions?.[0]?.question ?? parsed?.question
    return typeof question === 'string' ? question : undefined
  } catch {
    return interactivePrompt
  }
}

const text = (value: unknown) => (typeof value === 'string' && value.trim() ? value : undefined)

/** The details in one agent's entry, which has the same shape in the JSON file and the database. */
export function pickEntry(value: unknown): AgentDetails | null {
  const entry = value as { payload?: unknown; receivedAt?: unknown; source?: unknown; providerSession?: unknown } | null | undefined
  if (!entry || typeof entry !== 'object') return null
  const raw = entry.payload
  const payload = (typeof raw === 'string' ? safeParse(raw) : raw) as Record<string, unknown> | null
  if (!payload || typeof payload !== 'object') return null
  const session = (entry.providerSession && typeof entry.providerSession === 'object' ? entry.providerSession : {}) as Record<string, unknown>
  return {
    state: text(payload.state),
    receivedAt: typeof entry.receivedAt === 'number' ? entry.receivedAt : undefined,
    agentType: text(payload.agentType) ?? text(entry.source),
    // Tool output is not the agent speaking, and can hold anything a command printed.
    lastMessage: payload.lastAssistantMessageIsToolOutput === true ? undefined : text(payload.lastAssistantMessage),
    question: questionFrom(payload.interactivePrompt),
    tool: text(payload.toolName),
    sessionId: text(session.id),
    transcriptPath: text(session.transcriptPath),
    interrupted: payload.interrupted === true,
    sessionBoundary: payload.sessionBoundary === true
  }
}

/** The details for one pane in the JSON file of Orca before 1.4.261. */
export function pickDetails(file: unknown, paneKey: string): AgentDetails | null {
  return pickEntry((file as { entries?: Record<string, unknown> } | null)?.entries?.[paneKey])
}

function safeParse(value: string): unknown {
  try {
    return JSON.parse(value)
  } catch {
    return null
  }
}

// Only what is used here, so the plugin does not depend on how Orca's typings describe node:sqlite.
type Sqlite = {
  DatabaseSync: new (
    path: string,
    options?: { readOnly?: boolean; timeout?: number }
  ) => { prepare: (sql: string) => { get: (...params: unknown[]) => unknown }; close: () => void }
}

/** The pane's entry from Orca's database: null when it has none, undefined when there is no database. */
async function readDbEntry(paneKey: string, path: string): Promise<unknown> {
  if (!existsSync(path)) return undefined
  // Loaded only here, so a runtime without node:sqlite still starts and falls back to the JSON file.
  const { DatabaseSync } = (await import('node:sqlite')) as unknown as Sqlite
  // Read-only, and waits briefly rather than failing while Orca is writing.
  const db = new DatabaseSync(path, { readOnly: true, timeout: 1000 })
  try {
    // Orca separates the kind from the pane key with a NUL byte, which prints like a space.
    const row = db.prepare('SELECT value FROM rows WHERE key = ?').get(`entry\u0000${paneKey}`) as { value?: unknown } | undefined
    return typeof row?.value === 'string' ? safeParse(row.value) : null
  } finally {
    db.close()
  }
}

export type ReadOptions = {
  db?: string
  json?: string
  /** Told when the database is there but cannot be read, so a format change shows in the log. */
  onError?: (error: Error) => void
}

export async function readDetails(paneKey: string, options: ReadOptions = {}): Promise<AgentDetails | null> {
  const { db = statusDbPath(process.platform), json = statusFilePath(process.platform), onError } = options
  try {
    const entry = await readDbEntry(paneKey, db)
    // When the database is there it is the current record: an old JSON file would only be stale.
    if (entry !== undefined) return pickEntry(entry)
  } catch (error) {
    onError?.(error instanceof Error ? error : new Error(String(error)))
  }
  try {
    return pickDetails(JSON.parse(await readFile(json, 'utf8')), paneKey)
  } catch {
    return null
  }
}
