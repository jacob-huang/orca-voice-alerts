// Decides what to say from agent status events. Holds no Orca or audio code, so tests can drive it.
export type AgentState = 'working' | 'blocked' | 'waiting' | 'done'

export type AgentStatusEvent = {
  workspaceId: string | null
  paneKey: string
  state: AgentState
  mainAgent?: { state: AgentState; outcome?: string }
}

export type AlertKind = 'needsInput' | 'finished' | 'failed'
type Phase = 'working' | 'silent' | AlertKind

export type AlertsDeps = {
  /** False when the setting for this kind is off, or everything is muted. */
  enabled: (kind: AlertKind) => boolean | Promise<boolean>
  workspaceName: (workspaceId: string | null) => string | null | Promise<string | null>
  say: (text: string) => void
  now?: () => number
  /** Events this soon after start only record state: restored agents replay their status. */
  graceMs?: number
  /** A state must hold this long, so a brief permission prompt or turn boundary stays quiet. */
  settleMs?: number
}

// The main agent's state wins: subagents finishing should not read as the agent finishing.
export function phaseOf(event: AgentStatusEvent): Phase {
  const state = event.mainAgent?.state ?? event.state
  if (state === 'working') return 'working'
  if (state === 'blocked' || state === 'waiting') return 'needsInput'
  const outcome = event.mainAgent?.outcome
  if (outcome === 'failure') return 'failed'
  // The person stopped it, or a new turn replaced it: nothing to tell them.
  if (outcome === 'cancellation' || outcome === 'interruption' || outcome === 'superseded') return 'silent'
  return 'finished'
}

/** Workspace ids end in the folder path ("<repo>::/home/me/project"), so the id alone can name it. */
export function nameFromId(workspaceId: string): string | null {
  const path = workspaceId.split('::')[1]
  return path?.split('/').filter(Boolean).at(-1) ?? null
}

export function phrase(kind: AlertKind, workspace: string | null): string {
  const who = workspace ? `Agent in ${workspace}` : 'An agent'
  if (kind === 'needsInput') return `${who} needs input`
  return kind === 'failed' ? `${who} failed` : `${who} finished`
}

export function createAlerts(deps: AlertsDeps) {
  const now = deps.now ?? Date.now
  const graceMs = deps.graceMs ?? 5000
  const settleMs = deps.settleMs ?? 1500
  const startedAt = now()
  const phases = new Map<string, Phase>()
  const pending = new Map<string, ReturnType<typeof setTimeout>>()

  const announce = async (kind: AlertKind, event: AgentStatusEvent) => {
    if (!(await deps.enabled(kind))) return
    // A failed lookup should cost the name, not the alert.
    const name = await Promise.resolve(deps.workspaceName(event.workspaceId)).catch(() => null)
    deps.say(phrase(kind, name))
  }

  return {
    handle(event: AgentStatusEvent, onError: (error: unknown) => void = () => {}): void {
      const phase = phaseOf(event)
      const previous = phases.get(event.paneKey)
      if (phase === previous) return
      phases.set(event.paneKey, phase)

      const timer = pending.get(event.paneKey)
      if (timer) clearTimeout(timer)
      pending.delete(event.paneKey)

      if (phase === 'working' || phase === 'silent') return
      if (now() - startedAt < graceMs) return
      // A pane first seen as done finished before we were watching it.
      if (previous === undefined && phase !== 'needsInput') return

      pending.set(
        event.paneKey,
        setTimeout(() => {
          pending.delete(event.paneKey)
          announce(phase, event).catch(onError)
        }, settleMs)
      )
    },
    dispose(): void {
      for (const timer of pending.values()) clearTimeout(timer)
      pending.clear()
    }
  }
}
