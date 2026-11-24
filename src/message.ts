// Builds the spoken alert: "{When}. {Who} in {Where} on {Host} {How}. Task: {Task}. Done: {What}. Still in progress: {Rest}."
// Empty parts are dropped.
import type { AlertKind } from './alerts'

const AGENT_LABELS: Record<string, string> = { claude: 'Claude', codex: 'Codex', pi: 'Pi', omp: 'O M P', grok: 'Grok' }
const NOT_A_NAME = new Set(['claude', 'claude code', 'codex', 'pi', 'π', 'orca', 'agent', 'terminal', 'bash', 'zsh', 'shell'])
const DANGLING = new Set(['a', 'an', 'and', 'at', 'by', 'for', 'from', 'in', 'of', 'on', 'or', 'the', 'to', 'with'])
const MAX_TITLE_WORDS = 6

export function agentLabel(agentType: string | undefined): string | null {
  if (!agentType) return null
  const known = AGENT_LABELS[agentType.toLowerCase()]
  if (known) return known
  // Unknown kinds come from another program, so only a plain word gets spoken.
  return /^[a-z][a-z0-9-]{0,20}$/i.test(agentType) && agentType !== 'unknown'
    ? agentType[0].toUpperCase() + agentType.slice(1)
    : null
}

/** A spoken name for a machine: the first label of its host name, or null when that is not a plain name. */
export function hostLabel(name: string | undefined): string | null {
  const label = name?.trim().split('.')[0] ?? ''
  return /^[a-z0-9][a-z0-9-]{0,62}$/i.test(label) ? label : null
}

const MAX_ALIAS_LENGTH = 40

/**
 * The name that a person gave this machine, to say in place of its host name. Null when there is none.
 * Only letters, digits, spaces, hyphens and apostrophes are kept: a period would end the sentence too early.
 */
export function aliasLabel(alias: unknown): string | null {
  if (typeof alias !== 'string') return null
  const label = alias
    .replace(/[^\p{L}\p{N}\p{M}' -]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX_ALIAS_LENGTH)
    .trim()
  // A name of marks only, such as "-", says nothing.
  return /[\p{L}\p{N}]/u.test(label) ? label : null
}

/** What still runs under an agent whose own turn ended. The count is said only when it is known. */
export function subAgents(running: number | undefined): string {
  if (!running || running < 1) return 'sub-agents'
  return running === 1 ? '1 sub-agent' : `${running} sub-agents`
}

/** A spoken name for a terminal title, or null when it says nothing about the task. */
export function cleanTitle(title: string | undefined, where: string | null): string | null {
  if (!title) return null
  // Spinners and icons sit in front of the words.
  let cleaned = title.replace(/^[^\p{L}\p{N}]+/u, '').trim()
  if (/^π\b/u.test(cleaned)) cleaned = cleaned.replace(/^π\s*-?\s*/u, '')
  const worker = cleaned.match(/^worker-task_[0-9a-f]*?([0-9a-f]{1,5})$/i)
  if (worker) return `worker ${worker[1]}`
  if (where) {
    const suffix = new RegExp(`\\s*[|\\-–—:]\\s*${where.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'iu')
    cleaned = cleaned.replace(suffix, '').trim()
    if (cleaned.toLowerCase() === where.toLowerCase()) return null
  }
  const plain = cleaned.toLowerCase()
  if (!plain || NOT_A_NAME.has(plain) || /^(claude|codex|pi)( code)? (ready|idle|working|done)$/.test(plain)) return null
  const words = cleaned.split(/\s+/).slice(0, MAX_TITLE_WORDS)
  while (words.length > 1 && DANGLING.has(words.at(-1)!.toLowerCase())) words.pop()
  return words.join(' ')
}

/** Long unbroken strings are likely keys or hashes: nothing to read aloud, and maybe a secret. */
const looksSecret = (value: string) => /[A-Za-z0-9_+/=-]{32,}/.test(value)

/** A spoken name for a dispatched task. Whoever dispatched it wrote the text, so it gets the safeguards of What. */
export function cleanTask(task: string | undefined, where: string | null): string | null {
  if (!task || looksSecret(task.replace(/https?:\/\/\S+/g, ''))) return null
  return cleanTitle(speakable(task), where)
}

function speakable(value: string): string {
  return value
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/https?:\/\/\S+/g, 'a link')
    .replace(/(?:~|\.{0,2})?(?:\/[\w.@-]+){2,}\/?/g, (path) => path.split('/').filter(Boolean).at(-1) ?? '')
    // Code marks sit against their word, so they go without a trace: "(`a1b2`)" must not become "(a1b2 )".
    .replace(/`/g, '')
    .replace(/[*_#>|]/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/\s+([.,;:!?)\]])/g, '$1')
    .replace(/([(\[])\s+/g, '$1')
    .trim()
}

/** The first sentence that says something, or null. Lead-ins such as "Here's what I found:" do not. */
export function firstSentence(message: string | undefined): string | null {
  if (!message || looksSecret(message.replace(/https?:\/\/\S+/g, ''))) return null
  // Lines first, so a heading or list item does not run into the next line.
  for (const line of message.replace(/```[\s\S]*?```/g, '\n').split('\n')) {
    for (const sentence of speakable(line).split(/(?<=[.!?])\s+(?=[A-Z0-9"'])/)) {
      const trimmed = sentence.replace(/^[-–•\d.)\s]+/, '').trim()
      if (trimmed.split(' ').length < 3 || trimmed.endsWith(':')) continue
      return trimmed
    }
  }
  return null
}

export function speakableQuestion(question: string | undefined): string | null {
  if (!question || looksSecret(question.replace(/https?:\/\/\S+/g, ''))) return null
  return speakable(question) || null
}

export function clockTime(at: number): string {
  return new Date(at).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true })
}

export type SpokenParts = {
  kind: AlertKind
  when: string | null
  agent: string | null
  where: string | null
  /** The machine that the workspace is on. */
  host: string | null
  /** Replaces the plain verb, for "needs approval". */
  how?: string
  /** What the agent is working on: a dispatched task's title, or the title on its terminal tab. */
  task: string | null
  what: string | null
  /** What still runs, for "is partly done". */
  rest?: string | null
}

// "completed" means that nothing is left: an agent whose sub-agents still run "is partly done".
const VERBS: Record<AlertKind, string> = {
  needsInput: 'needs input',
  partlyDone: 'is partly done',
  finished: 'completed',
  failed: 'failed'
}

const asSentence = (text: string) => (/[.!?]$/.test(text) ? text : `${text}.`)

// Short sentences, because a listener cannot see punctuation: who, where and how first, then the task
// under its own label, then what is done, and last what still runs.
export function compose(parts: SpokenParts): string {
  const who = parts.agent ? `${parts.agent} agent` : 'An agent'
  const head = [who, parts.where && `in ${parts.where}`, parts.host && `on ${parts.host}`, parts.how ?? VERBS[parts.kind]]
    .filter(Boolean)
    .join(' ')
  const ended = parts.kind === 'finished' || parts.kind === 'partlyDone'
  return [
    parts.when,
    head,
    parts.task && `Task: ${parts.task}`,
    parts.what && ended ? `Done: ${parts.what}` : parts.what,
    parts.rest && `Still in progress: ${parts.rest}`
  ]
    .filter((part): part is string => Boolean(part))
    .map(asSentence)
    .join(' ')
}
