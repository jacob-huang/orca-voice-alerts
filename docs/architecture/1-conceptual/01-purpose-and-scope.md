# Purpose and scope

Level 1, conceptual. For all readers.

## The problem

A person runs many coding agents in Orca at the same time. Each agent works in its own pane. The person cannot watch every pane.

An agent often stops and waits. It can ask a question, ask for approval to use a tool, finish its turn, or fail. If the person does not see this, the agent stays idle and time is lost.

## What the plugin does

Voice Alerts speaks a short sentence when an [agent](../glossary.md#agent) needs the person. It speaks in three cases:

- The agent needs input: it asks a question or waits for approval.
- The agent finished its turn.
- The agent failed.

The person hears the alert, even when they look at a different window. Then they go to the agent and reply. They type the reply, or speak it through Orca's own voice dictation.

## The sentence

Every alert has the same form. The plugin drops each [sentence part](../glossary.md#sentence-part) that it does not know, or that the person turned off.

> {When}. {Who}, in {Where}, {How}: {What}.

| Part | Meaning | Example |
|---|---|---|
| When | The clock time of the event | 2:41 PM |
| Who | The agent type and the pane title | Claude agent, CEO brief |
| Where | The workspace name | orca |
| How | What happened | needs input, needs approval, finished, failed |
| What | The question, the tool, or the first useful sentence of the last message | Which database should I use? |

For complete examples of each case, see the table in [RUNBOOK.md, Using it](../../../RUNBOOK.md#using-it). (code: message.ts compose)

## What the plugin does not do

- It does not reply to agents, and it does not control them.
- It does not send data off the machine. All speech is made on the machine.
- It does not show alerts on the screen. Its only screen item is one status bar item.
- It does not speak when the person stops an agent.
- It does not keep a history of alerts. The plugin log shows recent sentences only.

## Who uses this library

| Reader | Need | Start with |
|---|---|---|
| New reader | Know what the plugin does and why | This level, then [Building blocks](../2-logical/01-building-blocks.md) |
| Feature developer | Know which part to change, and its rules | [Level 2](../2-logical/01-building-blocks.md), then [the guides](../guides/add-or-change-an-alert.md) |
| Maintainer | Find the cause of a fault, and react to Orca changes | [Failure and fallback](../2-logical/04-failure-and-fallback.md), then [After an Orca change](../guides/after-an-orca-change.md) |

Next: [System context](02-system-context.md)
