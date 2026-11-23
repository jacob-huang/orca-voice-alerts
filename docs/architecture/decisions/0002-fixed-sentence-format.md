# 0002. Use one fixed sentence format, and drop empty parts

## Status

Replaced by [0011](0011-short-labelled-sentences.md). It was recorded after the fact.

## Context

An alert can know many facts or few facts. The plugin can know the time, the agent type, the title, the workspace, what happened, and the message. Often some of these are missing.

## Decision

- Every alert uses one form: "{When}. {Who}, in {Where}, {How}: {What}."
- The plugin drops each part that is empty or turned off. The sentence stays correct without it.
- If no Who is known, the sentence starts with "Agent in {Where}" or "An agent".
- The person can turn off When, the agent type, the title and What, each with its own setting.
- The reason for one fixed form: reason not recorded.

## Consequences

- Every alert has its parts in the same order.
- A new part must fit into this form. See [Add or change an alert](../guides/add-or-change-an-alert.md).
- Two agents with the same title and type in one workspace sound the same. (see README.md, Voice Alerts)

## Evidence

- (code: message.ts compose)
- Test "the fixed format, and empty parts dropped" in `src/message.test.ts`.
- Commit `785b239`, 2026-11-06: "Alerts now read "{When}. {Who}, in {Where}, {How}: {What}." with empty parts dropped."
