# 0004. Wait for a grace period at start and a settle delay for each state

## Status

Recorded after the fact.

## Context

Two kinds of events would make alerts that the person does not need:

- At start, agents that Orca restores repeat their last status. (observed: Orca version not recorded; commit 48ae20a, 2026-11-06)
- During work, an agent can show a brief permission prompt, or pass a turn boundary. These states last only a moment.

## Decision

- **Grace period:** for 5 seconds after the worker starts, events only record each pane's phase. No alert starts.
- **Settle delay:** a new phase must stay for 1.5 seconds before its alert starts. A change during that time cancels the alert.
- **First seen:** a pane that is first seen as finished or failed gets no alert. A pane first seen as needing input gets an alert.

## Consequences

- Each alert comes at least 1.5 seconds after the change. The detail reads can add up to 2.1 seconds, so the delay can be up to about 3.6 seconds. See [0005](0005-drop-stale-details.md).
- An event in the first 5 seconds after a restart is lost. A worker restart after a file change in a dev copy also starts the grace period. (observed: Orca version not recorded; commit cfa6800, 2026-11-06)
- Tests set both times to small values. See [Testing](../3-technical/07-testing.md).

## Evidence

- (code: alerts.ts AlertsDeps graceMs settleMs), with the comments "restored agents replay their status" and "a brief permission prompt or turn boundary stays quiet".
- (code: alerts.ts createAlerts), with the comment "A pane first seen as done finished before we were watching it."
- Tests "events during the startup grace only record state", "a state that does not settle stays quiet", and "a pane first seen as done was not watched; first seen blocked still needs you" in `src/alerts.test.ts`.
- Commit `48ae20a`, 2026-11-06.
