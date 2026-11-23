# 0011. Speak short sentences, with a label on the task

## Status

Accepted, 2026-11-23. It replaces [0002](0002-fixed-sentence-format.md).

## Context

The old form was one sentence: "{When}. {Who}, in {Where}, {How}: {What}." Who held the agent type and the title, with a comma between them.

- A listener cannot see commas or a colon. The title had no label, so it was hard to tell the agent from its task.
- The agent type came only from Orca's status store. At the end of a pane's first turn the store often has no entry yet. The alert then named no agent: "12:50 PM. Voice alert format explanation, in orca-voice-alerts, finished." (observed: Orca 1.4.272, 2026-11-23)
- The title of a dispatched worker says little: "worker 1018e".
- Orca's host API has a documented call, `agents.list`, that gives each agent's type and its dispatched task.

## Decision

- Every alert uses one form: "{When}. {Who} in {Where} on {Host} {How}. Task: {Task}. Done: {What}. Still in progress: {Rest}."
- The form has up to six short sentences, always in this order: the time, then who, where, the machine and how, then the task, then what is done, then what still runs.
- Host is the machine that the workspace is on. The person has Orca on several machines, and must know which one speaks. Each machine speaks only for its own agents, unless the setting **Announce agents on other machines** is on.
- After "completed" and "is partly done", What has the spoken label "Done". The words "is partly done" and the Rest part are in decision [0012](0012-partly-done-and-completed.md).
- Who is the agent type and the word "agent". If the type is not known or is turned off, Who is "An agent".
- The task has its own sentence, and the spoken label "Task".
- Task is the title of the task that Orca dispatched to the agent. If there is none, it is the pane title.
- The agent type comes from Orca's agent list first, and then from the status store.
- For a tool approval, How is "needs approval" and What is "It wants to use" and the tool name.
- The plugin drops each part that is empty or turned off, as before. Host has its own setting, `speakHost`.

## Consequences

- The agent and the task have separate sentences, so a listener can tell them apart.
- The alert names the agent from the pane's first turn.
- An alert with a task has one more word, "Task".
- Each alert makes one more host call. If the call fails, the alert still plays.
- The change adds no capability. It adds the settings `speakHost` and `announceRemote`, so each machine must approve the update once.
- Orca gives plugins no name for a remote machine. An agent there is "on another machine".
- Two agents with the same task and type in one workspace still sound the same.
- The title of a dispatched task is tested with stand-in data only. No dispatched agent ran when this was written.

## Evidence

- (code: message.ts compose cleanTask; describe.ts describe; worker.ts start listedAgent)
- Tests "the fixed format, and empty parts dropped" in `src/message.test.ts`, "a dispatched task names the task, not its terminal title" in `src/describe.test.ts`, and "the agent's row in Orca's list gives the agent type and the dispatched task" in `src/worker.test.ts`.
- (observed: Orca 1.4.272, host API 1.10, 2026-11-23) For a pane key with no entry in the status store, the dev copy said: "12:58 PM. Claude agent in orca-voice-alerts finished. Task: Sentence format check." This was before Host and the word "completed" were added.
