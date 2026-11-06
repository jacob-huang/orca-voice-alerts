// Fills in the sentence for an alert from the event, the agent's details, and the worker's settings.
import type { AgentStatusEvent, AlertKind } from './alerts'
import type { AgentDetails } from './details'
import { agentLabel, cleanTitle, clockTime, compose, firstSentence, speakableQuestion } from './message'

export type SpokenSettings = { time: boolean; agentType: boolean; title: boolean; what: boolean }

export type DescribeDeps = {
  readDetails: (paneKey: string) => Promise<AgentDetails | null>
  workspaceName: (workspaceId: string | null) => Promise<string | null>
  settings: () => Promise<SpokenSettings>
  log?: (message: string) => void
  /** How long to wait for Orca's file to catch up with the event. */
  retries?: number
  retryMs?: number
}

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
    /** The sentence to speak, or null when the agent stopped because the person stopped it. */
    async describe(kind: AlertKind, event: AgentStatusEvent): Promise<string | null> {
      const [where, settings] = await Promise.all([
        deps.workspaceName(event.workspaceId).catch(() => null),
        deps.settings()
      ])
      const { details, stale } = await freshDetails(event)
      if (details?.interrupted || details?.sessionBoundary) return null

      let what: string | null = null
      let how: string | undefined
      if (kind === 'needsInput') {
        what = speakableQuestion(details?.question)
        if (!what && !details?.question && details?.tool && event.state === 'blocked') {
          // The tool name only: its input can hold commands and secrets.
          how = 'needs approval'
          what = `to use ${details.tool}`
        }
      } else {
        what = firstSentence(details?.lastMessage)
      }

      if (!details) deps.log?.(`no fresh details for ${event.paneKey}${stale ? `: file has ${stale.state}` : ''}`)
      const eventTime = event.receivedAt ?? Date.now()
      const title = cleanTitle(event.title, where) ?? titles.get(event.paneKey) ?? null
      // The type does not go stale, so an older entry is still good for it.
      const agent = agentLabel((details ?? stale)?.agentType)
      return compose({
        kind,
        how,
        when: settings.time ? clockTime(eventTime) : null,
        agent: settings.agentType ? agent : null,
        title: settings.title ? title : null,
        where,
        what: settings.what ? what : null
      })
    }
  }
}
