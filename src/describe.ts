// Fills in the sentence for an alert from the event, the agent's details, and the worker's settings.
import type { AgentStatusEvent, AlertKind } from './alerts'
import type { AgentDetails } from './details'
import { agentLabel, cleanTask, cleanTitle, clockTime, compose, firstSentence, speakableQuestion, subAgents } from './message'
import type { TurnRecord } from './transcript'

export type SpokenSettings = {
  time: boolean
  agentType: boolean
  title: boolean
  what: boolean
  host: boolean
  /** Speak for agents on other machines too. Off, each machine speaks only for its own agents. */
  remote: boolean
}

/** What Orca's own agent list says about the agent of an event. */
export type ListedAgent = { agentType?: string; task?: string }

/** The workspace of an event: its name, the spoken name of its machine, and if that is another machine. */
export type Workspace = { name: string | null; host: string | null; remote: boolean }

export type DescribeDeps = {
  readDetails: (paneKey: string) => Promise<AgentDetails | null>
  /** The agent's row in Orca's agent list, or null when it has none. Left out, only the status store is read. */
  listedAgent?: (event: AgentStatusEvent) => Promise<ListedAgent | null>
  /** The agent's own record of its turn, by its session id and the transcript path Orca knows for it. */
  turnRecord?: (sessionId: string, transcriptPath?: string) => Promise<TurnRecord | null>
  workspace: (event: AgentStatusEvent) => Promise<Workspace>
  settings: () => Promise<SpokenSettings>
  log?: (message: string) => void
  /** How long to wait for Orca's file to catch up with the event. */
  retries?: number
  retryMs?: number
}

const NOWHERE: Workspace = { name: null, host: null, remote: false }

// The file is rewritten often, but can trail the event by a moment.
const CLOCK_SLACK_MS = 2000

/** Details from before this event would read out an earlier turn's message. */
export function isFresh(details: AgentDetails | null, event: AgentStatusEvent & { receivedAt?: number }): boolean {
  if (!details || details.state !== (event.mainAgent?.state ?? event.state)) return false
  if (details.receivedAt === undefined || event.receivedAt === undefined) return false
  return details.receivedAt >= event.receivedAt - CLOCK_SLACK_MS
}

export function createDescriber(deps: DescribeDeps) {
  const retries = deps.retries ?? 3
  const retryMs = deps.retryMs ?? 700
  const titles = new Map<string, string>()
  /** The last message read out for each pane, so one message is not read out twice. */
  const spoken = new Map<string, string>()

  const freshDetails = async (event: AgentStatusEvent) => {
    for (let attempt = 0; ; attempt += 1) {
      const details = await deps.readDetails(event.paneKey)
      if (isFresh(details, event)) return { details, stale: null }
      if (attempt >= retries) return { details: null, stale: details }
      await new Promise((resolve) => setTimeout(resolve, retryMs))
    }
  }

  return {
    /** Titles change while an agent runs, and the useful one may be gone when it finishes. */
    note(event: AgentStatusEvent, where: string | null): void {
      const title = cleanTitle(event.title, where)
      if (title) titles.set(event.paneKey, title)
    },
    /** The sentence to speak, or null to stay silent: the person stopped the agent, or another machine speaks for it. */
    async describe(kind: AlertKind, event: AgentStatusEvent): Promise<string | null> {
      const [workspace, settings, listed] = await Promise.all([
        deps.workspace(event).catch(() => NOWHERE),
        deps.settings(),
        deps.listedAgent?.(event).catch(() => null) ?? null
      ])
      if (workspace.remote && !settings.remote) return null
      const where = workspace.name
      const { details, stale } = await freshDetails(event)
      if (details?.interrupted || details?.sessionBoundary) return null
      if (!details) deps.log?.(`no fresh details for ${event.paneKey}${stale ? `: file has ${stale.state}` : ''}`)

      // Orca's list has the type from the agent's first turn. The store's type does not go stale,
      // so an older entry is still good for it.
      const known = details ?? stale
      const agentType = listed?.agentType ?? known?.agentType

      let what: string | null = null
      let how: string | undefined
      let rest: string | null = null
      if (kind === 'needsInput') {
        what = speakableQuestion(details?.question)
        if (!what && !details?.question && details?.tool && event.state === 'blocked') {
          // The tool name only: its input can hold commands and secrets.
          how = 'needs approval'
          what = `It wants to use ${details.tool}`
        }
      } else {
        what = firstSentence(details?.lastMessage)
        // Orca saves its store minutes late, so the agent's own record of the turn is read too. Only Claude keeps one here.
        const sessionId = event.sessionId ?? details?.sessionId
        const claude = !agentType || agentType.toLowerCase() === 'claude'
        const record =
          claude && sessionId && (!what || kind === 'partlyDone')
            ? ((await deps.turnRecord?.(sessionId, known?.sessionId === sessionId ? known.transcriptPath : undefined).catch(() => null)) ?? null)
            : null
        what ??= firstSentence(record?.lastMessage)
        if (kind === 'partlyDone') rest = subAgents(record?.running)
        // "completed" can follow "is partly done" with no new message between them.
        if (what && spoken.get(event.paneKey) === what) what = null
        else if (what) spoken.set(event.paneKey, what)
      }

      const eventTime = event.receivedAt ?? Date.now()
      // A dispatched task's own title says more than its terminal's, which reads "worker 1018e".
      const task = cleanTask(listed?.task, where) ?? cleanTitle(event.title, where) ?? titles.get(event.paneKey) ?? null
      return compose({
        kind,
        how,
        when: settings.time ? clockTime(eventTime) : null,
        agent: settings.agentType ? agentLabel(agentType) : null,
        where,
        host: settings.host ? workspace.host : null,
        task: settings.title ? task : null,
        what: settings.what ? what : null,
        rest
      })
    }
  }
}
