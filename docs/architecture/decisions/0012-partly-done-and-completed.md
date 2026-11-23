# 0012. Say "is partly done" while subagents run, and "completed" when nothing is left

## Status

Accepted, 2026-11-23. It changes [0003](0003-main-agent-state-wins.md).

## Context

Decision 0003 lets the main agent's state win. That stops an alert when a subagent finishes while the main agent works. But it has a second effect. When the main agent ends its turn while its subagents still run, the plugin said "finished". The work was not finished, so the alert told the person a wrong thing.

- In this case Orca sends the pane state `working` with the main agent state `done`. (observed: Orca 1.4.272 with Claude, 2026-11-23)
- A subagent that starts and ends while the main agent works changes neither state. (observed: the same)
- When a subagent ends after the main agent stopped, Claude wakes the main agent. The main agent then works, and stops again.

## Decision

- The pane is finished only when the main agent is done and the pane state is `done` too.
- A main agent that is done in a pane that is not done has the phase and the alert kind `partlyDone`.
- The How part for `partlyDone` is "is partly done". The How part for `finished` is "completed", which means that nothing is left in progress.
- A partly done alert says what is done first, with the label "Done". Then it says what still runs, with the label "Still in progress".
- What still runs is the number of subagents that are not finished, such as "2 sub-agents". When the number is not known, it is the word "sub-agents".
- The plugin speaks when the main agent stops, not each time a subagent finishes. The person chose this.
- `partlyDone` has its own setting, **Announce informational progress (partly done)**, which is on by default. It is the only alert kind that needs nothing from the person. When it is off, the plugin stays silent until the agent needs input, fails or completes.
- For the other states, the main agent's state still wins, as in decision 0003.

## Consequences

- The plugin does not say "completed" while subagents run.
- A long job with subagents can make several partly done alerts: one each time the main agent stops again.
- A "completed" alert that follows a partly done alert does not repeat the same message.
- The rule needs Orca to send `mainAgent` and the pane state apart. An event with no `mainAgent` can only be finished.
- A new setting makes each machine approve the update.

## Evidence

- (code: alerts.ts phaseOf; message.ts compose subAgents; describe.ts describe)
- Tests "partly done speaks once, then completed speaks when the sub-agents are done too" in `src/alerts.test.ts`, and "a main agent that stops while its sub-agents run is partly done, then completed" in `src/worker.test.ts`.
- (observed: Orca 1.4.272, 2026-11-23) The old code said "1:22 PM. Claude agent in orca-voice-alerts finished." while a subagent of that agent ran for one more minute.
