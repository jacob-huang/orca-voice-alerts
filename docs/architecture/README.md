# Voice Alerts architecture library

Voice Alerts is an Orca plugin. It speaks a short sentence when a coding agent needs input, is partly done, completes or fails. These documents explain its design at three levels, so that people can understand, extend and maintain it. For a short introduction and the install, see the top-level [README.md](../../README.md).

## Contents

| Folder | Level | For | Documents |
|---|---|---|---|
| [1-conceptual](1-conceptual/01-purpose-and-scope.md) | What the plugin does, and why | All readers | [Purpose and scope](1-conceptual/01-purpose-and-scope.md), [System context](1-conceptual/02-system-context.md), [Alert life cycle](1-conceptual/03-alert-life-cycle.md), [Quality goals](1-conceptual/04-quality-goals.md) |
| [2-logical](2-logical/01-building-blocks.md) | The logical parts, and how data moves | Developers, maintainers | [Building blocks](2-logical/01-building-blocks.md), [Data flow](2-logical/02-data-flow.md), [Alert state machine](2-logical/03-alert-state-machine.md), [Failure and fallback](2-logical/04-failure-and-fallback.md), [Privacy and safety](2-logical/05-privacy-and-safety.md) |
| [3-technical](3-technical/01-modules.md) | Modules, Orca calls, processes, files | Developers | [Modules](3-technical/01-modules.md), [Orca integration](3-technical/02-orca-integration.md), [Status store](3-technical/03-status-store.md), [Claude transcript](3-technical/08-claude-transcript.md), [Speech pipeline](3-technical/04-speech-pipeline.md), [Settings](3-technical/05-settings.md), [Release and update](3-technical/06-release-and-update.md), [Testing](3-technical/07-testing.md) |
| [decisions](decisions/README.md) | Why the design is as it is | Developers, maintainers | 18 decision records |
| [guides](guides/add-or-change-an-alert.md) | How to do the most common changes | Developers, maintainers | [Add or change an alert](guides/add-or-change-an-alert.md), [Change the voice](guides/change-the-voice.md), [Add a platform](guides/add-a-platform.md), [After an Orca change](guides/after-an-orca-change.md) |

The [glossary](glossary.md) defines each term. Each term has one meaning in all documents.

## Reading paths

**New reader** (about 10 minutes):

1. [Purpose and scope](1-conceptual/01-purpose-and-scope.md)
2. [System context](1-conceptual/02-system-context.md)
3. [Alert life cycle](1-conceptual/03-alert-life-cycle.md)
4. [Building blocks](2-logical/01-building-blocks.md)

**Feature developer:**

1. [Quality goals](1-conceptual/04-quality-goals.md)
2. [Building blocks](2-logical/01-building-blocks.md)
3. [Data flow](2-logical/02-data-flow.md)
4. [Modules](3-technical/01-modules.md)
5. [Testing](3-technical/07-testing.md)
6. The guide for your change, and the decision records that it names

**Maintainer:**

1. [Failure and fallback](2-logical/04-failure-and-fallback.md)
2. [Status store](3-technical/03-status-store.md) and [Claude transcript](3-technical/08-claude-transcript.md)
3. [Orca integration](3-technical/02-orca-integration.md)
4. [After an Orca change](guides/after-an-orca-change.md)
5. [Release and update](3-technical/06-release-and-update.md)

## Notation key

### Diagram shapes

| Shape | Meaning |
|---|---|
| Rectangle | A part of the plugin, or a system |
| Rounded box | A person, or the end of a flow |
| Diamond | A decision |
| Cylinder | Orca, or a data store |
| Box with double sides | A library or a group of modules |
| Solid arrow | Data that moves, or a code import |
| Dotted arrow | Settings, or a type-only import |
| Blue box | The plugin, in the context diagram |
| Grey box | A system outside the plugin, in the context diagram |

All diagrams are Mermaid. GitHub shows them in the page.

### Source labels

Each important fact has a label that tells where it comes from.

| Label | Meaning |
|---|---|
| `(code: <file> <name>)` | The code shows it. The name is a function or a constant. |
| `(observed: Orca <version>, <date>)` | Someone saw this behavior of Orca on a machine. No Orca document states it. |
| `(observed: Orca version not recorded; commit <hash>, <date>)` | A commit or a code comment states the behavior, without an Orca version. |
| `(see RUNBOOK.md, <section>)` or `(see README.md, <section>)` | That file holds the fact. These documents do not copy it. |

Observed facts can change with any Orca release. Check them first when something stops working.

## Keep these documents current

Update the documents in the same commit as the code. Use this table to find the documents for each file.

| When you change | Update |
|---|---|
| `src/worker.ts` | [Building blocks](2-logical/01-building-blocks.md), [Data flow](2-logical/02-data-flow.md), [Failure and fallback](2-logical/04-failure-and-fallback.md), [Privacy and safety](2-logical/05-privacy-and-safety.md), [Modules](3-technical/01-modules.md), [Orca integration](3-technical/02-orca-integration.md), [Settings](3-technical/05-settings.md), [Testing](3-technical/07-testing.md), decision [0006](decisions/0006-read-the-status-store-defensively.md) |
| `src/alerts.ts` | [Glossary](glossary.md), [Alert life cycle](1-conceptual/03-alert-life-cycle.md), [Quality goals](1-conceptual/04-quality-goals.md), [Data flow](2-logical/02-data-flow.md), [Alert state machine](2-logical/03-alert-state-machine.md), [Modules](3-technical/01-modules.md), [Testing](3-technical/07-testing.md), [Add or change an alert](guides/add-or-change-an-alert.md), decisions [0003](decisions/0003-main-agent-state-wins.md) and [0004](decisions/0004-grace-period-and-settle-delay.md) |
| `src/describe.ts` | [Glossary](glossary.md), [Alert life cycle](1-conceptual/03-alert-life-cycle.md), [Data flow](2-logical/02-data-flow.md), [Alert state machine](2-logical/03-alert-state-machine.md), [Failure and fallback](2-logical/04-failure-and-fallback.md), [Privacy and safety](2-logical/05-privacy-and-safety.md), [Status store](3-technical/03-status-store.md), [Modules](3-technical/01-modules.md), decisions [0003](decisions/0003-main-agent-state-wins.md), [0005](decisions/0005-drop-stale-details.md) and [0008](decisions/0008-never-read-tool-input.md) |
| `src/details.ts` | [Glossary](glossary.md), [Failure and fallback](2-logical/04-failure-and-fallback.md), [Privacy and safety](2-logical/05-privacy-and-safety.md), [Status store](3-technical/03-status-store.md), [Modules](3-technical/01-modules.md), [Add a platform](guides/add-a-platform.md), decisions [0006](decisions/0006-read-the-status-store-defensively.md) and [0008](decisions/0008-never-read-tool-input.md) |
| `src/message.ts` | [Glossary](glossary.md), [Purpose and scope](1-conceptual/01-purpose-and-scope.md), [Privacy and safety](2-logical/05-privacy-and-safety.md), [Modules](3-technical/01-modules.md), [Add or change an alert](guides/add-or-change-an-alert.md), decisions [0011](decisions/0011-short-labelled-sentences.md) and [0008](decisions/0008-never-read-tool-input.md) |
| `src/transcript.ts` | [Glossary](glossary.md), [Data flow](2-logical/02-data-flow.md), [Failure and fallback](2-logical/04-failure-and-fallback.md), [Privacy and safety](2-logical/05-privacy-and-safety.md), [Claude transcript](3-technical/08-claude-transcript.md), [Modules](3-technical/01-modules.md), decision [0013](decisions/0013-read-the-agents-own-record.md) |
| `src/speaker.ts` | [Glossary](glossary.md), [Failure and fallback](2-logical/04-failure-and-fallback.md), [Privacy and safety](2-logical/05-privacy-and-safety.md), [Orca integration](3-technical/02-orca-integration.md), [Speech pipeline](3-technical/04-speech-pipeline.md), [Modules](3-technical/01-modules.md), [Change the voice](guides/change-the-voice.md), [Add a platform](guides/add-a-platform.md), decisions [0001](decisions/0001-local-speech-with-fallback.md), [0007](decisions/0007-one-phrase-at-a-time.md) and [0008](decisions/0008-never-read-tool-input.md) |
| `src/download.ts` | [System context](1-conceptual/02-system-context.md), [Quality goals](1-conceptual/04-quality-goals.md), [Building blocks](2-logical/01-building-blocks.md), [Failure and fallback](2-logical/04-failure-and-fallback.md), [Privacy and safety](2-logical/05-privacy-and-safety.md), [Speech pipeline](3-technical/04-speech-pipeline.md), [Modules](3-technical/01-modules.md), [Testing](3-technical/07-testing.md), [Change the voice](guides/change-the-voice.md), decisions [0017](decisions/0017-take-a-voice-from-outside-pipers-list.md) and [0018](decisions/0018-download-the-chosen-voice.md) |
| `orca-plugin.json` | [Glossary](glossary.md), [Quality goals](1-conceptual/04-quality-goals.md), [Privacy and safety](2-logical/05-privacy-and-safety.md), [Orca integration](3-technical/02-orca-integration.md), [Settings](3-technical/05-settings.md), decision [0010](decisions/0010-no-build-step.md) |
| `orca-catalog.json` | [Release and update](3-technical/06-release-and-update.md) |
| `scripts/release.py` | [Release and update](3-technical/06-release-and-update.md), decision [0009](decisions/0009-release-through-a-catalog.md) |
| A test file | [Testing](3-technical/07-testing.md), and the decision records that name the test |
| `README.md` or `RUNBOOK.md` | Each document that links to a heading you change. Find them with `grep -rn "RUNBOOK.md" docs/architecture`. |
| A new Orca version | [Status store](3-technical/03-status-store.md), and follow [After an Orca change](guides/after-an-orca-change.md) |

When you change a value, such as a time or a count, search the library for it. For example, run `grep -rn "1\.5" docs/architecture` before you change the settle delay.

If a document and the code disagree, the code is correct. Fix the document.

## Rules for these documents

- Write in ASD-STE100 Simplified Technical English. Keep each sentence to 20 words or fewer.
- Keep each document to about two screens.
- Link to `README.md` and `RUNBOOK.md`. Do not copy their procedures or tables.
- Give each important fact a source label.
- Use only `flowchart`, `sequenceDiagram`, `stateDiagram-v2` and `classDiagram` diagrams.

The design of this library is in [the design document](../superpowers/specs/2026-11-17-architecture-library-design.md).
