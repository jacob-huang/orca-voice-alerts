# 0006. Read Orca's status store defensively, as extra detail only

## Status

Recorded after the fact.

## Context

The agent type, the message and the question are not in the status event. Orca keeps them in its status store. Since decision [0011](0011-short-labelled-sentences.md), the agent type comes from Orca's agent list first, and from the store only when the list gives none. Orca does not document this store, and it changed the format in 1.4.261.

## Decision

- The status store gives extra detail only. The alert never depends on it.
- Any fault in the store costs only the details, never the alert. The reader catches every error.
- The plugin reads the SQLite database first, read-only. If it does not exist, the plugin reads the older JSON file.
- When the database exists, the plugin ignores the JSON file, which is then out of date.
- A database that cannot be read is logged once. The plugin does not log it for each alert.
- `node:sqlite` loads only when the database exists, so a runtime without it still starts.

## Consequences

- When Orca changes the store, alerts continue, with fewer parts.
- A maintainer must check the store after each Orca upgrade. (see RUNBOOK.md, After upgrading Orca)
- Agents in Orca's chat have no row, so their alerts have no What, and no agent type from the store. (observed: Orca 1.4.261, 2026-11-17)

## Evidence

- (code: details.ts), with the comment "anything unexpected here must cost only the extra detail, never the alert".
- (code: details.ts readDetails readDbEntry)
- (code: worker.ts start onDbError), with the comment "every alert would flood the log".
- Tests "an unexpected file costs the details, never an exception" and "a database with another layout is reported, not thrown" in `src/details.test.ts`.
- Commit `6bb49cf`, 2026-11-16: "A database that cannot be read is logged once and costs only the details."
