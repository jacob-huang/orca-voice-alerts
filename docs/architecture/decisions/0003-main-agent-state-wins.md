# 0003. The main agent's state wins over subagents

## Status

Recorded after the fact. Changed by [0012](0012-partly-done-and-completed.md): a main agent that is done in a pane that is not done is partly done, not finished.

## Context

A main agent can start subagents. The pane state can change when a subagent finishes, while the main agent still works. An alert at that time would tell the person a wrong thing.

## Decision

- When the status event has `mainAgent`, the plugin uses `mainAgent.state` and `mainAgent.outcome` to find the phase.
- Only when the event has no `mainAgent` does the plugin use the pane state.
- The freshness check also uses the main agent's state.
- One exception: the How part "needs approval" uses the pane state. It needs the pane state `blocked`, a tool name, and no question. (code: describe.ts describe)

## Consequences

- A subagent that finishes does not make a "finished" alert.
- The plugin depends on Orca to fill in `mainAgent` correctly.

## Evidence

- (code: alerts.ts phaseOf), with the comment "subagents finishing should not read as the agent finishing".
- (code: describe.ts isFresh)
- Test "the main agent decides, so a subagent finishing is not the agent finishing" in `src/alerts.test.ts`.
- Commit `48ae20a`, 2026-11-06.
