# 0005. Leave out stale details, and do not read an earlier turn

## Status

Recorded after the fact.

## Context

The What part comes from Orca's status store. The store can be behind the event. Then it holds the message of an earlier turn, or a different state.

## Decision

- The plugin uses details only when they are fresh. They must have the event's state, and be no more than 2 seconds older.
- It reads up to 4 times, 700 ms apart, to give the store time to catch up.
- If no fresh details come, the plugin drops What. It does not read the older message.
- The plugin still uses the agent type from older details, because the type does not change.

## Consequences

- The person never hears a message from an earlier turn.
- On Orca 1.4.261, What is usually missing, because Orca saves the store only every few minutes. (observed: Orca 1.4.261, 2026-11-16; see RUNBOOK.md, After upgrading Orca)
- An alert can wait up to about 2 seconds more for the detail reads.

## Evidence

- (code: describe.ts isFresh), with the comment "Details from before this event would read out an earlier turn's message."
- (code: describe.ts describe), with the comment "The type does not go stale, so an older entry is still good for it."
- Test "a stale message from an earlier turn is never read" in `src/describe.test.ts`.
- Commit `785b239`, 2026-11-06: "guarded against stale entries".
- Commit `6bb49cf`, 2026-11-16: "What is usually left out on 1.4.261 rather than read out from an earlier turn."
