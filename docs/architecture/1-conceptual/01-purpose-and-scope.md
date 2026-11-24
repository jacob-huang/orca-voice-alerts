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

Every alert has the same form: up to six short sentences, always in the same order. The plugin drops each [sentence part](../glossary.md#sentence-part) that it does not know, or that the person turned off.

> {When}. {Who} in {Where} on {Host} {How}. Task: {Task}. Done: {What}. Still in progress: {Rest}.

| Part | Meaning | Example |
|---|---|---|
| When | The clock time of the event | 2:41 PM |
| Who | The agent type, or "An agent" when it is not known | Claude agent |
| Where | The workspace name | orca |
| Host | The machine that the workspace is on: its host name, or the alias that the person gave it | devbox1 |
| How | What happened | needs input, needs approval, is partly done, completed, failed |
| Task | The title of the dispatched task, or else the pane title. It follows the word "Task". | CEO brief |
| What | The question, the tool, or the first useful sentence of the last message. After "completed" and "is partly done" it follows the word "Done". | Which database should I use? |
| Rest | What still runs, after "is partly done". It follows the words "Still in progress". | 2 sub-agents |

For complete examples of each case, see the table in [RUNBOOK.md, Using it](../../../RUNBOOK.md#using-it). "Completed" means that nothing is left in progress. For the reasons for this form, see decisions [0011](../decisions/0011-short-labelled-sentences.md) and [0012](../decisions/0012-partly-done-and-completed.md). (code: message.ts compose)

## What the plugin does not do

- It does not reply to agents, and it does not control them.
- It does not send data off the machine. All speech is made on the machine.
- It does not show alerts on the screen. Its only screen item is one status bar item.
- It does not speak when the person stops an agent.
- It does not keep its own history of alerts.

## Who uses this library

| Reader | Need | Start with |
|---|---|---|
| New reader | Know what the plugin does and why | This level, then [Building blocks](../2-logical/01-building-blocks.md) |
| Feature developer | Know which part to change, and its rules | [Level 2](../2-logical/01-building-blocks.md), then [the guides](../guides/add-or-change-an-alert.md) |
| Maintainer | Find the cause of a fault, and react to Orca changes | [Failure and fallback](../2-logical/04-failure-and-fallback.md), then [After an Orca change](../guides/after-an-orca-change.md) |

Next: [System context](02-system-context.md)
