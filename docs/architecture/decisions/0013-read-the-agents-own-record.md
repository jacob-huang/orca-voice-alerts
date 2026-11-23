# 0013. Read the Claude agent's own record of its turn

## Status

Accepted, 2026-11-23.

## Context

The What part came only from Orca's status store. Orca saves the store about every 3 minutes, so at alert time it usually holds an earlier turn. Decision [0005](0005-drop-stale-details.md) then drops What. Thus most alerts had no What. The store also could not say in time how many subagents still run.

Claude Code keeps its own files for each session: a transcript, and one small file for each subagent. They are up to date when the turn ends. Claude Code does not document them.

## Decision

- When fresh details give no message, the plugin reads the message that ended the turn from the Claude agent's transcript.
- The plugin takes the message only if it is the last thing that the main agent recorded. A tool call, a tool result or a new prompt after it means that it is from an earlier turn, and the plugin drops it. This keeps the rule of decision 0005.
- The plugin takes only text parts of the message. It never takes thinking, tool input or tool output. This keeps the rule of decision [0008](0008-never-read-tool-input.md).
- The plugin counts the subagents that have no `finished` mark. It reads only that mark, not what the subagent was asked to do.
- The plugin reads only the last 1 MB of the transcript.
- These files give extra detail only. Any fault costs the detail, never the alert, as in decision [0006](0006-read-the-status-store-defensively.md).
- The plugin reads the files only for Claude agents, and only when the event has a session id.

## Consequences

- Alerts for Claude agents on the same machine have What again.
- Other agents, and agents on other machines, have no such record. Their alerts have What only when the status store is fresh.
- The plugin now reads the person's conversation files. It needs no new capability, because a trusted worker has the person's own access.
- A maintainer must check the files after a Claude Code upgrade. See [Claude transcript](../3-technical/08-claude-transcript.md).
- A subagent that died without a `finished` mark is still counted.

## Evidence

- (code: transcript.ts; describe.ts describe)
- Tests in `src/transcript.test.ts`, and "the agent's own record gives What when Orca's store is late, and the store wins when it is fresh" in `src/describe.test.ts`.
- (observed: Claude Code in Orca 1.4.272, 2026-11-23) A running subagent's `meta.json` had no `finished` field. A finished one had `finished: true`.
