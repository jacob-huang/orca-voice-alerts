# Alert life cycle

Level 1, conceptual. This page tells how one change in an agent becomes one spoken sentence.

## From a change to a sentence

```mermaid
flowchart TD
  change["An agent changes state"] --> event["Orca sends a status event"]
  event --> phase{"Is the new phase<br/>different from the last one?"}
  phase -->|No| quiet1(["Silent"])
  phase -->|Yes| kind{"Which phase?"}
  kind -->|"working, stopped by the person, or replaced by a new turn"| quiet2(["Silent"])
  kind -->|"needs input, finished, failed"| grace{"Did the plugin start<br/>less than 5 seconds ago?"}
  grace -->|Yes| quiet5(["Silent"])
  grace -->|No| first{"Is this a new pane that is<br/>already finished or failed?"}
  first -->|Yes| quiet6(["Silent"])
  first -->|No| wait["Wait 1.5 seconds"]
  wait --> held{"Did the phase stay the same?"}
  held -->|No| quiet3(["Silent"])
  held -->|Yes| on{"Is this alert kind on,<br/>and is the plugin not muted?"}
  on -->|No| quiet4(["Silent"])
  on -->|Yes| build["Make the sentence"]
  build --> speak["Speak it"]
```

## The steps

1. **An agent changes state.** It starts to work, waits for the person, or stops.
2. **Orca sends an event.** The event names the pane and its new state.
3. **The plugin finds the phase.** The [phase](../glossary.md#phase) is the plugin's own name for what the pane does now. The plugin speaks only when the phase changes.
4. **The plugin waits.** The new phase must stay for 1.5 seconds. Thus a short state, such as a quick permission prompt, makes no sound. (code: alerts.ts createAlerts)
5. **The plugin checks the settings.** Each [alert kind](../glossary.md#alert-kind) has its own setting, and mute stops new alerts.
6. **The plugin makes the sentence.** It collects the sentence parts from the event, from Orca, from the status store, and from the agent's own record of its turn.
7. **The plugin speaks.** It speaks one sentence at a time, in order.

## The four alert kinds

| Kind | When it happens | How part |
|---|---|---|
| Needs input | The agent asks a question, or waits for approval to use a tool | needs input, or needs approval |
| Partly done | The main agent ends its turn with no failure, and its subagents still run | is partly done |
| Finished | The agent ends its turn with no failure, and nothing still runs | completed |
| Failed | The agent ends its turn with a failure | failed |

(code: alerts.ts phaseOf; describe.ts describe)

## When the plugin stays silent

The plugin stays silent in these cases. Each case prevents an alert that the person does not need.

- **The person stopped the agent.** The person already knows, so an alert has no value. (code: alerts.ts phaseOf; describe.ts describe)
- **A new turn replaced the old turn.** The agent did not stop, so there is nothing to tell. (code: alerts.ts phaseOf)
- **The plugin started less than 5 seconds ago.** Agents that Orca restores repeat their last status at start. (observed: Orca version not recorded; commit 48ae20a, 2026-11-06)
- **The plugin sees a pane for the first time, and it is already finished or failed.** It finished before the plugin watched it. A new pane that needs input still gets an alert. (code: alerts.ts createAlerts)
- **The phase changed again within 1.5 seconds.** The first phase was too short to matter.
- **The alert kind is off, or the plugin is muted.**
- **A subagent finished, but the main agent still works.** The [main agent](../glossary.md#main-agent) decides the phase. (code: alerts.ts phaseOf)

Next: [Quality goals](04-quality-goals.md)
