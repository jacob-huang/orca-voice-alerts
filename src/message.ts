// Builds the spoken sentence: "{When}. {Who}, in {Where}, {How}: {What}." Empty parts are dropped.
import type { AlertKind } from './alerts'

const AGENT_LABELS: Record<string, string> = { claude: 'Claude', codex: 'Codex', pi: 'Pi', omp: 'O M P', grok: 'Grok' }
const NOT_A_NAME = new Set(['claude', 'claude code', 'codex', 'pi', 'π', 'orca', 'agent', 'terminal', 'bash', 'zsh', 'shell'])
const DANGLING = new Set(['a', 'an', 'and', 'at', 'by', 'for', 'from', 'in', 'of', 'on', 'or', 'the', 'to', 'with'])
const MAX_TITLE_WORDS = 6
const MAX_WHAT_WORDS = 15
const MAX_QUESTION_WORDS = 30

export function agentLabel(agentType: string | undefined): string | null {
  if (!agentType) return null
  const known = AGENT_LABELS[agentType.toLowerCase()]
  if (known) return known
  // Unknown kinds come from another program, so only a plain word gets spoken.
  return /^[a-z][a-z0-9-]{0,20}$/i.test(agentType) && agentType !== 'unknown'
    ? agentType[0].toUpperCase() + agentType.slice(1)
    : null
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

function speakable(value: string): string {
  return value
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/https?:\/\/\S+/g, 'a link')
    .replace(/(?:~|\.{0,2})?(?:\/[\w.@-]+){2,}\/?/g, (path) => path.split('/').filter(Boolean).at(-1) ?? '')
    .replace(/[`*_#>|]/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/\s+([.,;:!?])/g, '$1')
    .trim()
}

function capWords(sentence: string, max = MAX_WHAT_WORDS): string {
  const words = sentence.split(' ')
  if (words.length <= max) return sentence
  const kept = words.slice(0, max)
  while (kept.length > 1 && DANGLING.has(kept.at(-1)!.toLowerCase().replace(/\W+$/, ''))) kept.pop()
  return kept.join(' ').replace(/[,;:.-]+$/, '')
}

/** The first sentence that says something, or null. Lead-ins such as "Here's what I found:" do not. */
export function firstSentence(message: string | undefined): string | null {
  if (!message || looksSecret(message.replace(/https?:\/\/\S+/g, ''))) return null
  // Lines first, so a heading or list item does not run into the next line.
  for (const line of message.replace(/```[\s\S]*?```/g, '\n').split('\n')) {
    for (const sentence of speakable(line).split(/(?<=[.!?])\s+(?=[A-Z0-9"'])/)) {
      const trimmed = sentence.replace(/^[-–•\d.)\s]+/, '').trim()
      if (trimmed.split(' ').length < 3 || trimmed.endsWith(':')) continue
      return capWords(trimmed)
    }
  }
  return null
}

/** A question gets more room than a summary, because cutting it can lose what is being asked. */
export function speakableQuestion(question: string | undefined): string | null {
  if (!question || looksSecret(question.replace(/https?:\/\/\S+/g, ''))) return null
  return capWords(speakable(question), MAX_QUESTION_WORDS) || null
}

export function clockTime(at: number): string {
  return new Date(at).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true })
}

export type SpokenParts = {
  kind: AlertKind
  when: string | null
  agent: string | null
  title: string | null
  where: string | null
  /** Replaces the plain verb, for "needs approval". */
  how?: string
  what: string | null
}

const VERBS: Record<AlertKind, string> = { needsInput: 'needs input', finished: 'finished', failed: 'failed' }

export function compose(parts: SpokenParts): string {
  const how = parts.how ?? VERBS[parts.kind]
  const who = [parts.agent && `${parts.agent} agent`, parts.title].filter(Boolean).join(', ')
  let head: string
  if (who) head = [who, parts.where && `in ${parts.where}`, how].filter(Boolean).join(', ')
  else head = parts.where ? `Agent in ${parts.where} ${how}` : `An agent ${how}`

  let sentence = parts.what ? `${head}: ${parts.what}` : head
  if (!/[.!?]$/.test(sentence)) sentence += '.'
  return parts.when ? `${parts.when}. ${sentence}` : sentence
}
