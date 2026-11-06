// Reads what Orca knows about an agent beyond the status event. The file is Orca's own and undocumented:
// anything unexpected here must cost only the extra detail, never the alert.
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
  interrupted: boolean
  sessionBoundary: boolean
}

export function statusFilePath(platform: NodeJS.Platform, home = homedir()): string {
  return platform === 'darwin'
    ? join(home, 'Library/Application Support/orca/agent-hooks/last-status.json')
    : join(home, '.config/orca/agent-hooks/last-status.json')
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

export function pickDetails(file: unknown, paneKey: string): AgentDetails | null {
  const entry = (file as { entries?: Record<string, unknown> } | null)?.entries?.[paneKey] as
    | { payload?: unknown; receivedAt?: unknown; source?: unknown }
    | undefined
  if (!entry || typeof entry !== 'object') return null
  const raw = entry.payload
  const payload = (typeof raw === 'string' ? safeParse(raw) : raw) as Record<string, unknown> | null
  if (!payload || typeof payload !== 'object') return null
  return {
    state: text(payload.state),
    receivedAt: typeof entry.receivedAt === 'number' ? entry.receivedAt : undefined,
    agentType: text(payload.agentType) ?? text(entry.source),
    // Tool output is not the agent speaking, and can hold anything a command printed.
    lastMessage: payload.lastAssistantMessageIsToolOutput === true ? undefined : text(payload.lastAssistantMessage),
    question: questionFrom(payload.interactivePrompt),
    tool: text(payload.toolName),
    interrupted: payload.interrupted === true,
    sessionBoundary: payload.sessionBoundary === true
  }
}

function safeParse(value: string): unknown {
  try {
    return JSON.parse(value)
  } catch {
    return null
  }
}

export async function readDetails(paneKey: string, path = statusFilePath(process.platform)): Promise<AgentDetails | null> {
  try {
    return pickDetails(JSON.parse(await readFile(path, 'utf8')), paneKey)
  } catch {
    return null
  }
}
