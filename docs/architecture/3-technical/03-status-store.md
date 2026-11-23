# Status store

Level 3, technical. For maintainers. This page tells how the plugin reads Orca's [status store](../glossary.md#status-store), and its known limits.

**Orca does not document this store.** Every fact on this page can change in any Orca release. The plugin treats the store as optional extra data. See decision [0006](../decisions/0006-read-the-status-store-defensively.md).

## Paths

| Orca version | Linux | macOS |
|---|---|---|
| 1.4.261 and later | `~/.config/orca/agent-hooks/last-status.db` | `~/Library/Application Support/orca/agent-hooks/last-status.db` |
| Before 1.4.261 | `~/.config/orca/agent-hooks/last-status.json` | `~/Library/Application Support/orca/agent-hooks/last-status.json` |

(code: details.ts statusDbPath statusFilePath)

The macOS path was confirmed on one Mac. (observed: Orca 1.4.261, 2026-11-17)

## How the plugin finds a pane's entry

```mermaid
flowchart TD
  start["readDetails(paneKey)"] --> exists{"Does last-status.db exist?"}
  exists -->|Yes| open["Open read-only, wait up to 1 s if Orca writes"]
  open --> row["SELECT value FROM rows WHERE key = entry + NUL + paneKey"]
  row --> pick["pickEntry(value)"]
  exists -->|No| json["Read last-status.json, entries[paneKey]"]
  open -->|error| log["Log once, then read the JSON file"]
  log --> json
  json --> pick
  pick --> details(["AgentDetails, or null"])
```

- **Database:** table `rows`, with columns `key` and `value`. The key is `entry`, a NUL byte, and the pane key. The value is JSON text. (code: details.ts readDbEntry) (observed: Orca 1.4.261, 2026-11-16; see RUNBOOK.md, After upgrading Orca)
- **JSON file:** an object with `entries`, keyed by pane key. (code: details.ts pickDetails)
- **One entry:** the same shape in both. It has `receivedAt`, an optional `source`, and a `payload`. The payload can be an object or JSON text. (code: details.ts pickEntry)

## Fields that the plugin uses

| Payload field | Becomes | Use |
|---|---|---|
| `state` | `state` | Freshness check |
| `agentType`, else the entry's `source` | `agentType` | The agent type in Who, when Orca's agent list gives none |
| `lastAssistantMessage` | `lastMessage` | What, for finished and failed. Not used if `lastAssistantMessageIsToolOutput` is true. |
| `interactivePrompt` | `question` | What, for needs input. The plugin takes the first question from the prompt JSON. |
| `toolName` | `tool` | How becomes "needs approval", and What becomes "It wants to use" the tool. Only when the pane state is `blocked` and there is no question. |
| `interrupted` | `interrupted` | Silent if true |
| `sessionBoundary` | `sessionBoundary` | Silent if true |
| the entry's `receivedAt` | `receivedAt` | Freshness check |
| the entry's `providerSession.id` | `sessionId` | Checks that the transcript path is for the event's session |
| the entry's `providerSession.transcriptPath` | `transcriptPath` | Where the agent's transcript is. See [Claude transcript](08-claude-transcript.md). |

(code: details.ts pickEntry questionFrom)

## The freshness rule

Details are fresh only if both are true:

1. The details have the same state as the event. The event's main agent state is used when it exists.
2. The details' `receivedAt` is no more than 2 seconds before the event's `receivedAt`.

If either time is missing, the details are not fresh. (code: describe.ts isFresh CLOCK_SLACK_MS)

The Sentence builder reads up to 4 times, 700 ms apart, to wait for fresh details. If none come, it drops What. If Orca's agent list gives no agent type, it keeps the type from the older entry. (code: describe.ts createDescriber describe)

## Known limits

- **A new pane has no row at first.** At the end of a pane's first turn, the store often has no entry for it yet. The agent type then comes only from Orca's agent list. (observed: Orca 1.4.272, 2026-11-23)
- **Batch saves.** Orca 1.4.261 saves the database about every 3 minutes, not on each change. Thus at alert time the entry often holds an earlier state. What then comes from the Claude agent's transcript, and is left out for other agents. (observed: Orca 1.4.261, 2026-11-16; see RUNBOOK.md, After upgrading Orca)
- **Chat sessions have no row.** Agents in Orca's own chat get no What, and no agent type from the store. Their pane keys start with `structured-agent-session-`. (observed: Orca 1.4.261, 2026-11-17)
- **The old JSON file is ignored when the database exists.** It is out of date then. (code: details.ts readDetails)

## When Orca changes the store

Run the check in [RUNBOOK.md, After upgrading Orca](../../../RUNBOOK.md#after-upgrading-orca). Then follow [After an Orca change](../guides/after-an-orca-change.md).

Next: [Speech pipeline](04-speech-pipeline.md)
