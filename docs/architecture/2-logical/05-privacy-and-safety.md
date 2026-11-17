# Privacy and safety

Level 2, logical system. This page tells what the plugin reads, speaks and writes, and the safeguards on agent text.

These are safeguards, not a guarantee. The plugin can still speak something sensitive. (see README.md, Voice Alerts)

## What the plugin reads

| Source | Data | Access |
|---|---|---|
| Status events | Pane key, state, outcome, title, workspace id, time | Capability `agent:read` |
| Workspace list | Workspace ids and names | Capability `workspace:read` |
| Plugin settings | The values of its own settings | Capability `settings:own` |
| Orca's status store | Each pane's details, including the last message and the question | Direct file read, as the person's user account |

The plugin reads the status store directly from disk. No capability covers this read. It works because a [trusted worker](../glossary.md#trusted-worker) runs with the person's own access. (code: details.ts readDetails; orca-plugin.json execution)

The plugin opens the database read-only. It never writes to Orca's files. (code: details.ts readDbEntry)

## What the plugin speaks

Only the sentence. The What part can hold part of an agent's message or question. The person can turn off What with the **Say what happened** setting.

## What the plugin writes

| Where | What | Notes |
|---|---|---|
| The plugin log | Each status event: pane key, state, outcome, workspace id and title | The workspace id includes the folder path. |
| The plugin log | Each spoken sentence, after `say:` | Includes What when it is on. |
| The plugin log | Errors | Some error texts can include file paths. |
| A temporary folder | One sound file for each Piper sentence | Removed when the sentence ends. |

## Safeguards on agent text

Text from agents can hold commands, paths, links and secrets. The plugin applies these safeguards before it speaks. (code: message.ts; describe.ts describe; details.ts pickEntry)

| Safeguard | Effect | Code |
|---|---|---|
| Tool input is never read | For a tool approval, only the tool name is spoken | `describe.ts describe` |
| Tool output is not a message | Text that is tool output does not become What | `details.ts pickEntry` |
| Secret check | A run of 32 or more key-like characters drops What | `message.ts looksSecret` |
| Links | Each Markdown link becomes its text. Each bare web address becomes the words "a link". | `message.ts speakable` |
| Paths | Each path becomes its last name only | `message.ts speakable` |
| Code blocks | Code blocks are not spoken | `message.ts speakable` |
| First sentence only | What from a message is one useful sentence | `message.ts firstSentence` |
| Unknown agent types | Only a plain word is spoken as the agent type | `message.ts agentLabel` |

## Safeguards on processes

| Safeguard | Effect | Code |
|---|---|---|
| No shell | Each voice starts as a program with a list of arguments. Text cannot run as a command. | `speaker.ts` |
| Text on stdin | Piper gets the sentence on its input, not as an argument. | `speaker.ts createPiper` |
| No text as a flag | Each sentence starts with the time or a word, so it cannot start with `-`. | `speaker.ts spdSay`; `message.ts compose` |
| Time limit | Each process stops after 5 minutes. | `speaker.ts SPEAK_TIMEOUT_MS` |

## Known gaps

- The secret check finds long key-like strings only. A short password in a message can still be spoken.
- The title and the workspace name are spoken without a secret check.
- The log keeps the spoken sentences. Other people with access to the log can read them.

For the reasons, see the decision record [0008](../decisions/0008-never-read-tool-input.md).

Next: [Level 3, modules](../3-technical/01-modules.md)
