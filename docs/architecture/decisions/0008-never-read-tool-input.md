# 0008. Never read tool input, and drop text that looks like a secret

## Status

Recorded after the fact.

## Context

The plugin speaks text from agents aloud, and writes it to the log. This text can hold commands, command output, file paths and secrets.

## Decision

- For a tool approval, the plugin speaks only the tool name. It never reads the tool input.
- Text that the store marks as tool output does not become What.
- If a message or a question has a run of 32 or more key-like characters, the plugin drops What.
- Links, paths and code blocks become short words, or are not spoken.
- Voices start without a shell. Piper gets the text on its input.

## Consequences

- Commands and their output are not spoken.
- Some useful messages lose their What, because they hold a long hash or key.
- These are safeguards, not a guarantee. A short secret can still be spoken. See [Privacy and safety](../2-logical/05-privacy-and-safety.md).

## Evidence

- (code: describe.ts describe), with the comment "The tool name only: its input can hold commands and secrets."
- (code: details.ts pickEntry), with the comment "Tool output is not the agent speaking, and can hold anything a command printed."
- (code: message.ts looksSecret), with the comment "Long unbroken strings are likely keys or hashes: nothing to read aloud, and maybe a secret."
- (code: speaker.ts createPiper), with the comment "Reading from stdin keeps workspace names away from the argument list."
- Commit `785b239`, 2026-11-06: "Tool input is never read, and text with key-like strings is not read aloud."
