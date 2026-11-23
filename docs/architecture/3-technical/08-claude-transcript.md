# Claude transcript

Level 3, technical. For developers and maintainers. This page shows what the plugin reads from a Claude agent's own files, and the rules that keep the read safe.

Claude Code does not document these files. The facts here were observed with Claude Code in Orca 1.4.272 on 2026-11-23. For the reasons, see decision [0013](../decisions/0013-read-the-agents-own-record.md).

## The files

| File | Content | The plugin reads |
|---|---|---|
| `~/.claude/projects/<project>/<session id>.jsonl` | The transcript: one JSON record on each line | The last 1 MB |
| `~/.claude/projects/<project>/<session id>/subagents/agent-<id>.meta.json` | One small file for each subagent of the session | The field `finished` only |

If the environment variable `CLAUDE_CONFIG_DIR` is set, the plugin uses that folder and not `~/.claude`. (code: transcript.ts claudeDir)

## How the plugin finds the transcript

1. The session id comes from the status event, or else from fresh details.
2. The plugin accepts the session id only if it has the form of a Claude session id. Thus it cannot point outside the folder. (code: transcript.ts findTranscript)
3. If Orca's status store has a transcript path for the same session, and the file exists, the plugin uses it.
4. Otherwise the plugin looks for `<session id>.jsonl` in each project folder.

## The message that ended the turn

The plugin reads the lines from the end. (code: transcript.ts lastMessageIn)

| Record | What the plugin does |
|---|---|
| Not `user` or `assistant`, or `isSidechain` is true, or `isMeta` is true, or not JSON | Passes over it |
| `assistant` with `stop_reason` `end_turn` | Takes its text parts. It continues with earlier records of the same message id. |
| Any other `assistant` record, or a `user` record | Stops |

Thus the plugin has a message only when the message that ended the turn is the last thing that the main agent recorded. If the turn still runs, or a new prompt came, the plugin has no message. Claude Code writes each part of one message as its own record, so thinking and text are separate records.

## The subagents that still run

The plugin counts the `agent-*.meta.json` files that do not have `finished: true`. A file that is not JSON is not counted. (code: transcript.ts runningSubAgents)

## Known limits

- **Claude only.** Other agents keep no such files here. The plugin does not read the files when the agent type is known and is not Claude.
- **The same machine only.** For an agent on another machine, the files are on that machine.
- **A dead subagent.** A subagent that died without a `finished` mark is still counted.
- **A very long last record.** If the last record is larger than 1 MB, the plugin has no message.

## After a Claude Code upgrade

Let a Claude agent start a background subagent and end its turn. Then read the last `say:` lines of the plugin log. The first alert must say "is partly done", with a "Done" sentence and "Still in progress: 1 sub-agent". The alert after the subagent ends must say "completed". If "Done" or the number is missing, compare the files with this page, and update `src/transcript.ts`.
