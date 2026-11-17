# Alert state machine

Level 2, logical system. This page shows how the Alert decider tracks each pane, and when it starts an alert.

## From the event to a phase

The decider first turns each event into one [phase](../glossary.md#phase). It uses the main agent's state if the event has it. Otherwise it uses the pane state. (code: alerts.ts phaseOf)

| State | Outcome of the main agent | Phase |
|---|---|---|
| `working` | any | `working` |
| `blocked` or `waiting` | any | `needsInput` |
| `done` | `failure` | `failed` |
| `done` | `cancellation`, `interruption` or `superseded` | `silent` |
| `done` | any other, or none | `finished` |

## The phases of one pane

Each pane has its own state machine. The decider keeps it in memory.

```mermaid
stateDiagram-v2
  [*] --> Unknown
  Unknown --> working
  Unknown --> needsInput: alert
  Unknown --> finished: no alert
  Unknown --> failed: no alert
  Unknown --> silent

  working --> needsInput: alert
  working --> finished: alert
  working --> failed: alert
  working --> silent

  needsInput --> working
  needsInput --> finished: alert
  needsInput --> failed: alert
  needsInput --> silent

  finished --> working
  finished --> needsInput: alert
  failed --> working
  failed --> needsInput: alert
  silent --> working
  silent --> needsInput: alert
```

Unknown means that the decider has no record of the pane yet. The diagram leaves out the changes between `finished` and `failed`. Each of those starts an alert. A change from `finished` or `failed` to `silent` starts no alert, because `silent` is a quiet phase.

## The rules on each event

The decider applies these rules in this order. (code: alerts.ts createAlerts handle)

1. **Same phase:** if the phase did not change, do nothing. A timer that runs continues to run.
2. **Record:** keep the new phase, and cancel the pane's timer if one runs.
3. **Quiet phases:** if the new phase is `working` or `silent`, stop here.
4. **Grace period:** if the worker started less than 5 seconds ago, stop here. (code: alerts.ts createAlerts graceMs)
5. **First seen:** if the decider had no record of the pane, and the phase is not `needsInput`, stop here.
6. **Settle delay:** start a timer for 1.5 seconds. (code: alerts.ts createAlerts settleMs)
7. **Alert:** when the timer ends, check the setting for the alert kind and mute. Then ask for the sentence and speak it.

The "alert" labels in the diagram mean that rule 6 starts a timer. They do not mean that speech is certain. The grace period in rule 4 stops all alerts in the first 5 seconds. A setting or the Sentence builder can also stop an alert.

## Why the rules exist

| Rule | Reason |
|---|---|
| Same phase | Many events do not change the phase. For example, `blocked` and `waiting` both give `needsInput`. (code: alerts.ts phaseOf) |
| Quiet phases | Work is not news. A stop by the person is not news to the person. |
| Grace period | Agents that Orca restores repeat their last status at start. (observed: Orca version not recorded; commit 48ae20a, 2026-11-06) |
| First seen | A pane that is already done finished before the plugin watched it. A pane that already waits still needs the person. |
| Settle delay | A brief permission prompt or a turn boundary would otherwise make an alert. (code: alerts.ts AlertsDeps settleMs) |
| Main agent wins | A subagent that finishes must not sound like the agent finished. (code: alerts.ts phaseOf) |

For the full reasons, see the decision records [0003](../decisions/0003-main-agent-state-wins.md) and [0004](../decisions/0004-grace-period-and-settle-delay.md).

## A second chance to stay silent

The Sentence builder can also stop an alert. It returns no sentence when the fresh details show an interruption or a session boundary. (code: describe.ts describe)

Next: [Failure and fallback](04-failure-and-fallback.md)
