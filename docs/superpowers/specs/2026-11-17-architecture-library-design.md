# Design: architecture library for Voice Alerts

Date: 2026-11-17. Status: draft, waiting for approval.

## 1. Intent

The owner wants a set of architecture documents in `docs/`. The documents help people to:

- understand the design of the Voice Alerts plugin,
- add or change features without breaking safeguards,
- maintain the plugin when Orca, Piper or the operating system changes.

The documents show the plugin at three levels: conceptual, logical system, and technical.

## 2. Readers

- **A new reader** wants to know what the plugin does and why, in 10 minutes.
- **A feature developer** wants to know which part to change, and which rules that part must keep.
- **A maintainer** wants to find the cause of a fault, and to react to a new Orca release.

The documents are for people. Orca agents also read the repository, so the documents must be easy for an agent to parse: plain Markdown, clear headings, and exact file and function names.

## 3. Goals

1. Give three levels, each in its own folder, with diagrams and short text.
2. Keep the reasons for design decisions, in decision records.
3. Give task guides for the most probable changes.
4. Connect the levels: each logical part names its technical module, and each module names its logical part.
5. Show the source of each important fact (see section 7.3).
6. Tell maintainers which document to update when a given source file changes.

## 4. Non-goals

- The library does not replace `README.md` or `RUNBOOK.md`. It links to them for install steps, operation, and the Orca upgrade check.
- No reference for each function. The code and its comments do that job.
- No documents about Orca internals that the plugin does not use.
- No change to plugin code, tests, the manifest or the catalog.

## 5. Anti-goals (a failure even if the files exist)

- A document copies a fact from `README.md` or `RUNBOOK.md`, so that the two can drift apart.
- A diagram or a statement does not agree with the code at the time of the commit.
- A guess about Orca's behavior is written as a fact.
- The documents are so long that nobody reads them. The plugin has about 860 lines of code.

## 6. Constraints

- **Diagrams:** Mermaid inside Markdown code blocks. The owner chose this. GitHub must show each diagram. Use only `flowchart`, `sequenceDiagram`, `stateDiagram-v2` and `classDiagram`. Do not use new or beta diagram types, such as `architecture-beta` or `C4Context`, because GitHub support for them is not complete.
- **Language:** ASD-STE100 Simplified Technical English, in prose, table cells and diagram labels. Sentences have at most 20 words. Use the active voice and one topic in each sentence. Use approved words in their approved meanings, for example "show", "make", "use", "find" and "keep". Technical names stay as they are: file names, function names, setting keys, commands, and quoted log lines. Domain terms that are not approved words, such as "transpile", "fingerprint" or "catalog", are technical names: define each one in `glossary.md` and use it only in that meaning. Do not use "stale" as a general word; use "old" or "out of date", except in the defined term "stale details". *(Builder's question; settled by the author.)*
- **No tools added to the repository.** No `package.json`, no build step, no generated files.
- **Links:** relative Markdown links only, so that they work on GitHub and in a local clone.
- **Length:** each document fits in about two screens (about 150 lines or fewer, diagrams included). If a document becomes longer, split it.

## 7. Approaches

### 7.1 Options considered

- **A. One folder for each level, plus decision records and task guides.** The folders match the three levels that the owner asked for. Decision records keep the reasons. **The owner chose this.**
- **B. The C4 model plus decision records.** C4 is a known standard. But the plugin is one worker process, so the container level is almost empty. Also, the C4 level names do not match the owner's three levels.
- **C. arc42, one document with 12 sections.** Many sections would be empty for a plugin of this size. Rejected.

Approach A uses C4-style diagrams inside each level. Thus readers who know C4 can still read them.

### 7.2 Diagram format

Mermaid was chosen over PlantUML with exported SVG, and over draw.io. Mermaid is text, so a code change and its diagram change can go in one commit and one review. GitHub shows it without tools.

### 7.3 Fact sources

Each important fact has one of these source labels, placed after the fact:

- **Code:** `(code: alerts.ts phaseOf)`. Give the file and the function or constant. Do not give line numbers, because they change.
- **Observed:** `(observed: Orca 1.4.261, 2026-11-17)`. This is behavior of Orca or of the operating system that was seen on a machine, but that no document from Orca states.
- **Runbook:** `(see RUNBOOK.md, After upgrading Orca)`. Use this when the runbook already holds the fact. Link to it and do not copy it.

Facts about Orca's status store and about Orca's update timing are the most likely to change. They must always have a label.

**Rules for the labels** *(builder's questions; settled by the author)*:

- **Restating a fact is permitted. Copying text is not.** A document may restate a fact from `README.md` or `RUNBOOK.md` in one or two sentences, when the design cannot be explained without it. The restatement always has a link to its source. Do not copy procedures, command blocks, tables, or whole paragraphs. Do not restate numbers that Orca controls, such as the update timing; link to them. Diagrams may show facts from those files, because a diagram explains structure, not procedure.
- **Observed facts with a runbook source** get both labels: `(observed: Orca 1.4.261, 2026-11-17; see RUNBOOK.md, After upgrading Orca)`.
- **Observed facts without a recorded version** come from code comments or commit messages about Orca. Label them with the commit: `(observed: Orca version not recorded; commit cfa6800, 2026-11-06)`. Use the commit that first added the comment or the behavior, and the commit's date.
- **No new live observations.** Do not run new tests against Orca to make these documents. One exception: the chat-session limit was seen in this session on 2026-11-17 with Orca 1.4.261, so it gets that label.

## 8. The library

All files go in `docs/architecture/`. Numbers in file names give the reading order.

```
docs/architecture/
  README.md
  glossary.md
  1-conceptual/
    01-purpose-and-scope.md
    02-system-context.md
    03-alert-life-cycle.md
    04-quality-goals.md
  2-logical/
    01-building-blocks.md
    02-data-flow.md
    03-alert-state-machine.md
    04-failure-and-fallback.md
    05-privacy-and-safety.md
  3-technical/
    01-modules.md
    02-orca-integration.md
    03-status-store.md
    04-speech-pipeline.md
    05-settings.md
    06-release-and-update.md
    07-testing.md
  decisions/
    README.md
    0001 ... 0010 (see 8.5)
  guides/
    add-or-change-an-alert.md
    change-the-voice.md
    add-a-platform.md
    after-an-orca-change.md
```

### 8.1 `README.md` (the index)

- One paragraph about the plugin, and a link to the top-level `README.md`.
- **Reading paths** for the three readers in section 2. Each path is a short ordered list of documents.
- **Notation key:** the shapes and colors in the diagrams, and the fact source labels from 7.3.
- **Keep these documents current:** a table from each source file to the documents that describe it. For example, `src/alerts.ts` maps to `2-logical/03-alert-state-machine.md` and `3-technical/01-modules.md`. The table also tells contributors to update the documents in the same commit as the code.

### 8.2 `glossary.md`

Define the terms that the code and the documents use: agent, main agent, subagent, pane, pane key, workspace, workspace id, phase, alert kind, grace period, settle delay, details, fresh details, What, sentence part, speech runner, primary voice, backup voice, catalog, release, approval fingerprint, dev copy, installed copy.

### 8.3 Level 1: conceptual

Readers: everyone. No file or function names, except in fact labels.

- **`01-purpose-and-scope.md`:** The problem: a person runs agents and does not watch every terminal. What the plugin does, and what it does not do: it does not reply to agents and it sends nothing off the machine. The fixed sentence format, with one example. Link to the table of examples in `RUNBOOK.md`, section "Using it"; do not copy it.
- **`02-system-context.md`:** A C4-style context diagram as a Mermaid `flowchart`. It shows the person, the agents, Orca, the plugin, Piper, the system voice, the audio output, and GitHub (catalog and releases). One line for each arrow says what moves along it.
- **`03-alert-life-cycle.md`:** From "an agent changes state" to "the person hears a sentence", in plain words and one simple `flowchart`. The three alert kinds, and the cases that stay silent: the person stopped the agent, the start-up period, a short state, a pane that was already finished when watching started.
- **`04-quality-goals.md`:** The qualities the design protects, with the trade-off and the evidence for each. Candidates: data stays on the machine; no silent failure; no old or wrong news; no flood of alerts; safe handling of text from agents; works with fewer details when Orca's undocumented store changes.
  - **No overall ranking** *(builder's question; settled by the author)*. The code and the history do not rank all the goals. Give an order only where the evidence shows one, for example the comment "Stale news is worse than missed news" in `speaker.ts`. Show each such order as a pair: "A is preferred to B", with its evidence.
  - **Keep two kinds of privacy apart.** "Nothing leaves the machine" is a design rule. "People near the speaker hear the message" is a known exposure: `speakWhat` is on by default, and spoken sentences go to the plugin log. State this trade-off plainly, and link to the privacy notes in `README.md`.

### 8.4 Level 2: logical system

Readers: feature developers and maintainers. Logical part names come first. Module names appear only in the mapping tables.

- **`01-building-blocks.md`:** A component `flowchart` with these logical parts: Event intake, Alert decider, Detail lookup, Sentence builder, Speech queue, Voice backends (primary and backup), Controls (mute, test phrase, status bar), Settings. A table gives, for each part: its duty, the rules it must keep, its module, and its test file.
- **`02-data-flow.md`:** A `sequenceDiagram` for one alert, from the `agent.status.changed` event to the audio output. A table of the data items: event fields, details fields, settings, and the sentence parts, with the part that makes and the part that uses each item.
- **`03-alert-state-machine.md`:** A `stateDiagram-v2` of the phases for each pane: working, needsInput, finished, failed, silent. It shows the grace period (5 s), the settle delay (1.5 s), the rule that the main agent's state wins, and the first-seen rule. Use the values in the code, with code labels.
- **`04-failure-and-fallback.md`:** One `flowchart` for each chain: Piper, then the system voice, then "Voice failed"; the database, then the JSON file, then no details; the workspace list, then the name from the workspace id; stale speech files that the worker removes at start. For each failure: what the person sees or hears, and the log line.
- **`05-privacy-and-safety.md`:** What the plugin reads, what it speaks, and what it writes to the log. The safeguards: tool input is never read; tool output is not the agent speaking; strings that look like secrets drop What; links and paths become short words; no shell is used to start processes; text goes to Piper on stdin, not as an argument. Say clearly that these are safeguards, not a guarantee, as `README.md` does.

### 8.5 Level 3: technical

Readers: developers who change code.

- **`01-modules.md`:** A `flowchart` of the import graph of `src/`. For each module: its logical part, its main exports, what it imports, and its test file. Note that `alerts.ts`, `describe.ts` and `message.ts` hold no Orca or audio code, so that tests can drive them.
- **`02-orca-integration.md`:** What `orca-plugin.json` declares: execution level, capabilities, event, commands, status bar item. The host calls the worker uses (`settings.get`, `settings.set`, `statusBar.update`, `workspace.list`). The worker life cycle: `activate`, `start`, `deactivate`. Orca transpiles `src/worker.ts` when it loads, so there is no build step. The reduced environment that Orca gives workers, and its effects (absolute paths on macOS, `XDG_RUNTIME_DIR` on Linux).
- **`03-status-store.md`:** The two store formats and their paths on each platform. How the plugin finds a pane's entry. The freshness rule (state must match, and `receivedAt` within 2 s). Known limits, each with an observed label: the database saves in batches on Orca 1.4.261; chat sessions have no row. Link to the runbook check; do not copy it.
- **`04-speech-pipeline.md`:** A `sequenceDiagram` of the processes: Piper reads stdin and writes a WAV file, the player plays it, the file is removed. The backup voices. The queue (one phrase at a time, at most 4 waiting, the oldest dropped). The rate mappings (Piper length scale, `say` words per minute, `spd-say` rate). The 5-minute timeout, the stop behavior, and the stale-file cleanup.
- **`05-settings.md`:** A table of each setting key: default, effect, and the module that reads it. Take keys and defaults from `orca-plugin.json`, and name it as the source.
- **`06-release-and-update.md`:** A `sequenceDiagram` of `scripts/release.py`: tests, version bump, commit, tag, catalog commit, push, GitHub release. Then how machines get the release through the catalog. For Orca's timing and approval rules, link to `RUNBOOK.md` Updates; do not copy them. Include forks only as a link to the `README.md` section.
- **`07-testing.md`:** Each test file and what it covers. The points where tests put in fakes: the `start` options, `SpeechRunner`, and the `ReadOptions` paths. The commands to run the tests, as a link to `README.md` Develop.

### 8.6 Decision records

- `decisions/README.md` gives the record format and a list of all records.
- Format of each record: Title, Status, Context, Decision, Consequences, Evidence. Evidence names the code and the commits that show the decision.
- Status for all first records: **"Recorded after the fact"**. The records come from the code and the history, not from notes made at the time. Do not invent reasons. If the code and the history do not show a reason, say "Reason not recorded."
- Proposed records. The builder may merge or split them, but each must have evidence:
  1. Speak on the machine with Piper, and fall back to the system voice.
  2. Use one fixed sentence format, and drop empty parts.
  3. The main agent's state wins over subagents.
  4. Wait for a grace period at start and a settle delay for each state.
  5. Leave out details that are stale, and do not read an earlier turn.
  6. Read Orca's undocumented store defensively, as extra detail only.
  7. Speak one phrase at a time, and drop the oldest when the queue is full.
  8. Never read tool input, and drop text that looks like a secret.
  9. Distribute through an Orca catalog in this repository.
  10. Use no build step; Orca transpiles the TypeScript.

### 8.7 Task guides

Each guide is a procedure: the files to change, the rules to keep, the tests to add, and how to check the result. Each guide links to the level documents and decision records it depends on.

- **`add-or-change-an-alert.md`:** Add a sentence part or an alert kind, or change the sentence. Includes the matching setting in `orca-plugin.json`.
- **`change-the-voice.md`:** Change the Piper model, or add a new speech backend.
- **`add-a-platform.md`:** What a new operating system needs: paths, player, backup voice, environment.
- **`after-an-orca-change.md`:** What to do when Orca changes its status store, its events or its plugin API. Link to the runbook check, and do not copy it.

## 9. Other changes

- Add one line to the "Develop" section of the top-level `README.md` that links to `docs/architecture/README.md`. This is the only change outside `docs/`.

## 10. Checks before handing over

1. **Accuracy:** a reviewer who did not write the documents compares each statement, diagram and value with the code at the commit. Every mismatch is fixed.
2. **Diagrams:** every Mermaid block must parse. The builder chooses how to check this, for example with the Mermaid CLI from a temporary folder, or by viewing the files on GitHub. The tool must not be added to the repository.
3. **Links:** every relative link points to a file or heading that exists.
4. **Duplication:** no procedure, command block, table or paragraph copies `README.md` or `RUNBOOK.md`. Each restated fact has a link to its source (see 7.3).
5. **Language:** sentences have at most 20 words, except for quoted text and code names. A reviewer also reads for words that are not approved and not in `glossary.md`.
6. **Plugin tests still pass** (`orca plugin test .`), because nothing outside `docs/` changes except one README line.

## 11. Delivery

- All work stays on the branch `docs/architecture-library`, which already exists.
- This design document is committed on that branch, in `docs/superpowers/specs/`.
- Commits are local. The owner decides when to merge and push.

## 12. Left to the builder

- The exact wording, headings and diagram layout.
- Merging or splitting decision records, if each still has evidence.
- Splitting a document that becomes longer than about 150 lines.
- Colors in diagrams, if the notation key explains them.
