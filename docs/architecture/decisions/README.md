# Decision records

Each record tells one design decision: the problem, the decision, and its results. Read a record before you change the code that it names. Many rules in the code look strange until you know their reason.

## Status of these records

Records 0001 to 0010 were **recorded after the fact**. They were written on 2026-11-17 from the code and the Git history. Nobody wrote them when the decisions were made. Later records have the status Accepted.

Thus a record gives a reason only when the code or a commit states it. Otherwise it says "Reason not recorded."

## Format

Each record has these sections:

| Section | Content |
|---|---|
| Status | Recorded after the fact, Accepted, or Replaced by another record |
| Context | The problem that the decision solves |
| Decision | What the code does |
| Consequences | What follows from the decision, good and bad |
| Evidence | The code and the commits that show the decision |

For a new decision, copy an existing record. Give it the next number and the status Accepted. If it replaces a record, change the old record's status to "Replaced by" and the new number.

## Records

| Number | Title | Status |
|---|---|---|
| [0001](0001-local-speech-with-fallback.md) | Speak on the machine with Piper, and fall back to the system voice | Recorded after the fact, changed by 0018 |
| [0002](0002-fixed-sentence-format.md) | Use one fixed sentence format, and drop empty parts | Replaced by 0011 |
| [0003](0003-main-agent-state-wins.md) | The main agent's state wins over subagents | Recorded after the fact, changed by 0012 |
| [0004](0004-grace-period-and-settle-delay.md) | Wait for a grace period at start and a settle delay for each state | Recorded after the fact |
| [0005](0005-drop-stale-details.md) | Leave out stale details, and do not read an earlier turn | Recorded after the fact |
| [0006](0006-read-the-status-store-defensively.md) | Read Orca's status store defensively, as extra detail only | Recorded after the fact |
| [0007](0007-one-phrase-at-a-time.md) | Speak one phrase at a time, and drop the oldest when the queue is full | Recorded after the fact |
| [0008](0008-never-read-tool-input.md) | Never read tool input, and drop text that looks like a secret | Recorded after the fact |
| [0009](0009-release-through-a-catalog.md) | Distribute through an Orca catalog in this repository | Recorded after the fact |
| [0010](0010-no-build-step.md) | Use no build step | Recorded after the fact |
| [0011](0011-short-labelled-sentences.md) | Speak short sentences, with a label on the task | Accepted |
| [0012](0012-partly-done-and-completed.md) | Say "is partly done" while subagents run, and "completed" when nothing is left | Accepted |
| [0013](0013-read-the-agents-own-record.md) | Read the Claude agent's own record of its turn | Accepted |
| [0014](0014-choose-the-voice-from-a-list.md) | Let the person choose the voice from a fixed list | Accepted, added to by 0017 and 0018 |
| [0015](0015-choose-the-sound-output-by-name.md) | Let the person choose the sound output by its name | Replaced by 0016 |
| [0016](0016-choose-the-sound-output-in-a-panel.md) | Let the person choose the sound output from a list in a panel | Accepted |
| [0017](0017-take-a-voice-from-outside-pipers-list.md) | Take a voice from outside Piper's own list | Accepted, added to by 0018 |
| [0018](0018-download-the-chosen-voice.md) | Download the chosen voice when the machine lacks it | Accepted, changed by 0019 |
| [0019](0019-install-piper-and-the-voices.md) | Install Piper and all voices | Accepted |

Next: [Guides](../guides/add-or-change-an-alert.md)
