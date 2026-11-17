# Architecture Library Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Write the Voice Alerts architecture library in `docs/architecture/`, at the conceptual, logical and technical levels, with decision records and task guides.

**Architecture:** Plain Markdown files with Mermaid diagrams, one folder for each level. A checker script outside the repository is the "test" for each task: it checks links, sentence length, diagram syntax and copied text. A reviewer who did not write the documents checks them against the code at the end.

**Tech Stack:** Markdown, Mermaid (GitHub rendering), Python 3 for the checker, `@mermaid-js/mermaid-cli` 12.2.0 with the system Chrome, outside the repository.

**Spec:** `docs/superpowers/specs/2026-11-17-architecture-library-design.md`. Read it first. Section numbers below ("spec 8.4") refer to it. The plan does not repeat the content lists in spec section 8.

## Global Constraints

- Branch: `docs/architecture-library`. Commits are local. Do not push or merge.
- Change nothing outside `docs/`, except one link line in `README.md` (Task 8).
- Diagram types: only `flowchart`, `sequenceDiagram`, `stateDiagram-v2`, `classDiagram`. No `architecture-beta`, no `C4Context`.
- Language: ASD-STE100 in prose, table cells and diagram labels. At most 20 words in each sentence. Active voice. Approved words in approved meanings. Code names, setting keys, commands and quoted log lines stay as they are.
- Domain terms that are not approved words are defined in `docs/architecture/glossary.md` and used only in that meaning. "stale" only in the term "stale details".
- Each document is about 150 lines or fewer, diagrams included.
- Relative links only.
- Fact labels, exactly in these forms (spec 7.3):
  - `(code: <file> <function or constant>)`, no line numbers.
  - `(observed: Orca <version>, <date>)`, optionally followed by `; see RUNBOOK.md, <section>`.
  - `(observed: Orca version not recorded; commit <hash>, <date>)`.
  - `(see RUNBOOK.md, <section>)` or `(see README.md, <section>)`.
- Restate a fact from `README.md` or `RUNBOOK.md` in at most two sentences, with a link. Never copy procedures, command blocks, tables or paragraphs. Never restate Orca's update timing numbers.
- Do not invent reasons in decision records. With no evidence, write "Reason not recorded."
- No new live tests against Orca.

## Values pinned by the code

Use these values. Each has its code label. Check them again against the code before each commit, because the code wins.

| Value | Code label |
|---|---|
| Grace period 5000 ms | `alerts.ts createAlerts graceMs` |
| Settle delay 1500 ms | `alerts.ts createAlerts settleMs` |
| Detail retries 3, 700 ms apart | `describe.ts createDescriber` |
| Fresh if same state and `receivedAt` within 2000 ms of the event | `describe.ts isFresh CLOCK_SLACK_MS` |
| Queue: one phrase at a time, at most 4 waiting, oldest dropped | `speaker.ts createSpeaker maxQueued` |
| Process timeout 5 minutes | `speaker.ts SPEAK_TIMEOUT_MS` |
| Leftover WAV files removed when older than 11 minutes | `speaker.ts STALE_WAV_MS` |
| Piper length scale `1 - rate/200`, two decimals | `speaker.ts lengthScale` |
| macOS `say` words per minute `175 × (1 + rate/200)` | `speaker.ts wordsPerMinute` |
| Title at most 6 words | `message.ts MAX_TITLE_WORDS` |
| Unbroken run of 32 or more key-like characters drops What | `message.ts looksSecret` |
| Phases: working, needsInput, finished, failed, silent | `alerts.ts phaseOf` |
| Silent outcomes: cancellation, interruption, superseded | `alerts.ts phaseOf` |
| Status store row key: `entry`, NUL byte, pane key | `details.ts readDbEntry` |

## Observed facts and their labels

| Fact | Label |
|---|---|
| Restored agents replay their status at start | `(observed: Orca version not recorded; commit 48ae20a, 2026-11-06)` |
| Workers start with a reduced environment | `(observed: Orca version not recorded; commit 48ae20a, 2026-11-06)` |
| Some live workspaces are missing from `workspace.list` | `(observed: Orca version not recorded; commit cfa6800, 2026-11-06)` |
| Orca 1.4.261 moved the store to `last-status.db` and saves it about every 3 minutes | `(observed: Orca 1.4.261, 2026-11-16; see RUNBOOK.md, After upgrading Orca)` |
| Orca chat sessions have no row in the store | `(observed: Orca 1.4.261, 2026-11-17)` |

## Review Focus

1. **A value or a rule in a document does not match the code.** A reader expects the documents to be true at the commit. Each task has a step that compares its documents with "Values pinned by the code" and with the code.
2. **A diagram parses with the local Mermaid CLI but looks wrong on GitHub.** Keep labels plain: put labels with parentheses, colons or slashes in double quotes, and use no Markdown strings, HTML or icons in labels. Task 9 has the owner view the files on GitHub after a push, because only they decide to push.
3. **A link to a heading in `RUNBOOK.md` breaks**, because GitHub makes anchors from the heading text, for example `#6-verify-it-speaks`. The checker tests anchors in Task 1.
4. **The "Keep these documents current" table misses a source file**, so a maintainer does not update a document. Task 8 checks that each tracked source file is in the table.
5. **A term is used without a definition, or with a second meaning.** Task 9's reviewer reads for this against `glossary.md`.

---

### Task 1: Checker script outside the repository

**Files:**
- Create: `/tmp/va-doc-check/check.py` (not in the repository)
- Create: `/tmp/va-doc-check/puppeteer.json`
- Create: `/tmp/va-doc-check/fixtures/good.md`, `/tmp/va-doc-check/fixtures/bad.md`

**Interfaces:**
- Produces: `python3 -I /tmp/va-doc-check/check.py <repo-root> <file.md>...`. Exit 0 when every check passes. Otherwise exit 1, with one line per problem: `<file>:<line>: <check>: <detail>`. Check names: `link`, `anchor`, `length`, `diagram-type`, `mermaid`, `copied`.

- [ ] **Step 1: Install the Mermaid CLI in `/tmp/va-doc-check`**

Run: `cd /tmp/va-doc-check && PUPPETEER_SKIP_DOWNLOAD=1 npm install --no-save @mermaid-js/mermaid-cli@12.2.0`
Write `puppeteer.json` as `{"executablePath": "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", "headless": "new"}`.
Expected: `node_modules/.bin/mmdc` exists.

- [ ] **Step 2: Write the fixtures**

`good.md`: one 10-word sentence, a link to `../../RUNBOOK.md#6-verify-it-speaks` (resolved against the repo root given on the command line), one valid `flowchart LR` block.
`bad.md`, one problem on each line, in this order: a link to `missing.md`; a link to `RUNBOOK.md#no-such-heading`; a sentence of 25 words; an `architecture-beta` block; a `flowchart` block with an unclosed bracket; the line "The plugin looks in exactly these paths. Ryan is the voice it uses." copied from `RUNBOOK.md`.

- [ ] **Step 3: Write `check.py`**

Rules:
- Links: resolve relative to the file. Skip `http(s):` and `mailto:`. For `#anchor`, make GitHub slugs from the target's headings: lower case, remove characters that are not letters, digits, spaces or `-`, spaces to `-`.
- Length: split prose into sentences on `.`, `!`, `?` followed by a space or end of line. Skip fenced code, headings, and lines inside blockquotes that quote source text (`> "`). Check table cells as separate text. An inline code span counts as one word. Flag more than 20 words.
- Diagrams: the first non-empty line of each ```` ```mermaid ```` block must start with one of the four allowed types. Write each block to `/tmp/va-doc-check/out/` and run `mmdc -p puppeteer.json -i <block>.mmd -o <block>.svg`. A non-zero exit is a `mermaid` problem.
- Copied: normalize spaces and case. Flag any sentence of 12 or more words that also appears in `README.md` or `RUNBOOK.md` at the repo root.

- [ ] **Step 4: Run the checker on the fixtures**

Run: `python3 -I /tmp/va-doc-check/check.py <repo> /tmp/va-doc-check/fixtures/good.md` → exit 0, no output.
Run: `python3 -I /tmp/va-doc-check/check.py <repo> /tmp/va-doc-check/fixtures/bad.md` → exit 1, exactly six lines, one each of `link`, `anchor`, `length`, `diagram-type`, `mermaid`, `copied`.

No commit: nothing in this task is in the repository.

### Task 2: Glossary

**Files:**
- Create: `docs/architecture/glossary.md`

**Interfaces:**
- Produces: one `###` heading for each term, so other documents link to `glossary.md#<slug>`. Terms: the list in spec 8.2, plus `transpile`, `stale details`, `trusted worker`, `capability`, `host call`, `status store`.

- [ ] **Step 1: Write the glossary.** Each entry: one or two sentences, and the code label or source where the term comes from. Sort the terms alphabetically.
- [ ] **Step 2: Compare each definition with the code.** Expected: each definition matches the code that uses the term.
- [ ] **Step 3: Run the checker.** Run: `python3 -I /tmp/va-doc-check/check.py . docs/architecture/glossary.md`. Expected: exit 0.
- [ ] **Step 4: Commit.** `git add docs/architecture/glossary.md && git commit -m "Add architecture glossary"`

### Task 3: Level 1, conceptual

**Files:**
- Create: `docs/architecture/1-conceptual/01-purpose-and-scope.md`, `02-system-context.md`, `03-alert-life-cycle.md`, `04-quality-goals.md`

**Interfaces:**
- Consumes: glossary anchors from Task 2.
- Produces: the file names above. Each file ends with a "Next" link to the next file in the reading order. `04` links to `../2-logical/01-building-blocks.md`, which Task 4 makes; the checker reports it until then, which is expected.

- [ ] **Step 1: Write the four documents** as spec 8.3 lists, with the rules on quality goals from that section.
- [ ] **Step 2: Compare with the code.** Check the silent cases in `03` against `alerts.ts handle` and `phaseOf`. Check each quality goal in `04` has evidence: a code label or a commit.
- [ ] **Step 3: Run the checker on the four files.** Expected: exit 0, except the one `link` line for `../2-logical/01-building-blocks.md`.
- [ ] **Step 4: Commit.** `git commit -m "Add conceptual architecture documents"`

### Task 4: Level 2, logical system

**Files:**
- Create: `docs/architecture/2-logical/01-building-blocks.md`, `02-data-flow.md`, `03-alert-state-machine.md`, `04-failure-and-fallback.md`, `05-privacy-and-safety.md`

**Interfaces:**
- Consumes: glossary anchors.
- Produces: these logical part names, used without change in Tasks 5 to 7: **Event intake, Alert decider, Detail lookup, Sentence builder, Speech queue, Voice backends, Controls, Settings.** The mapping table in `01` maps them to modules: Event intake and Controls → `worker.ts`; Alert decider → `alerts.ts`; Detail lookup → `details.ts` and `describe.ts`; Sentence builder → `describe.ts` and `message.ts`; Speech queue and Voice backends → `speaker.ts`; Settings → `orca-plugin.json` and `worker.ts`.

- [ ] **Step 1: Write the five documents** as spec 8.4 lists.
- [ ] **Step 2: Compare with the code.** Every transition in the `stateDiagram-v2` of `03` must match `alerts.ts handle`. Every log line quoted in `04` must appear in `worker.ts` or `describe.ts` word for word. Every value must match "Values pinned by the code".
- [ ] **Step 3: Run the checker on the five files.** Expected: exit 0, except `link` lines for Level 3 files.
- [ ] **Step 4: Commit.** `git commit -m "Add logical architecture documents"`

### Task 5: Level 3, technical

**Files:**
- Create: `docs/architecture/3-technical/01-modules.md`, `02-orca-integration.md`, `03-status-store.md`, `04-speech-pipeline.md`, `05-settings.md`, `06-release-and-update.md`, `07-testing.md`

**Interfaces:**
- Consumes: the logical part names from Task 4.
- Produces: the file names above, which Tasks 6 to 8 link to.

- [ ] **Step 1: Write the seven documents** as spec 8.5 lists.
- [ ] **Step 2: Compare with the code.**
  - The import graph in `01` matches the `import` lines in `src/*.ts`, test files excluded.
  - The host calls in `02` are exactly those that `worker.ts` passes to `orca.host.call`.
  - The table in `05` has every key in `orca-plugin.json` `contributes.settings`, with the same defaults.
  - The release steps in `06` match the order in `scripts/release.py`.
  - The test list in `07` matches `ls src/*.test.ts scripts/test_release.py`.
- [ ] **Step 3: Run the checker on the seven files.** Expected: exit 0, except `link` lines for `decisions/` and `guides/`.
- [ ] **Step 4: Commit.** `git commit -m "Add technical architecture documents"`

### Task 6: Decision records

**Files:**
- Create: `docs/architecture/decisions/README.md`
- Create: `docs/architecture/decisions/0001-<slug>.md` … one file for each record in spec 8.6. Slugs are short kebab-case names of the decision, for example `0001-local-speech-with-fallback.md`.

**Interfaces:**
- Produces: the record file names. `decisions/README.md` lists them in a table: number, title, status.

- [ ] **Step 1: Find the evidence for each record.** Use `git log -S` and `git show` on the commits in the "Observed facts" table and on `48ae20a`, `785b239`, `b649734`, `6bb49cf`, `c1e5bc9`. Note the commit and the code label for each record.
- [ ] **Step 2: Write the records.** Sections: Title, Status ("Recorded after the fact"), Context, Decision, Consequences, Evidence. With no evidence for the reason, write "Reason not recorded."
- [ ] **Step 3: Check each reason has evidence.** Expected: every sentence in Context and Decision that gives a reason has a code label or a commit hash in Evidence.
- [ ] **Step 4: Run the checker on all files in `decisions/`.** Expected: exit 0, except `link` lines for `guides/`.
- [ ] **Step 5: Commit.** `git commit -m "Add architecture decision records"`

### Task 7: Task guides

**Files:**
- Create: `docs/architecture/guides/add-or-change-an-alert.md`, `change-the-voice.md`, `add-a-platform.md`, `after-an-orca-change.md`

**Interfaces:**
- Consumes: Level 2 and 3 files, and decision records, for links.

- [ ] **Step 1: Write the four guides** as spec 8.7 lists. Each is a numbered procedure, one instruction for each step, in the imperative.
- [ ] **Step 2: Walk each guide against the code.** Expected: every file, function and test file a guide names exists, and the order of the steps would work.
- [ ] **Step 3: Run the checker on the four guides.** Expected: exit 0.
- [ ] **Step 4: Commit.** `git commit -m "Add architecture task guides"`

### Task 8: Index and the README link

**Files:**
- Create: `docs/architecture/README.md`
- Modify: `README.md`, section "Develop": add one line that links to `docs/architecture/README.md`.

**Interfaces:**
- Consumes: every file from Tasks 2 to 7.

- [ ] **Step 1: Write the index** as spec 8.1 lists: a paragraph, reading paths for the three readers, the notation key, and the "Keep these documents current" table.
- [ ] **Step 2: Check the table is complete.**
Run: `for f in $(git ls-files 'src/*.ts' scripts/release.py orca-plugin.json orca-catalog.json | grep -v '\.test\.ts$'); do grep -q "$f" docs/architecture/README.md || echo "missing: $f"; done`
Expected: no output.
- [ ] **Step 3: Add the README line.** One sentence, at the end of "Develop", for example: "For the design, read [the architecture library](docs/architecture/README.md)."
- [ ] **Step 4: Run the checker on every file in the library.**
Run: `python3 -I /tmp/va-doc-check/check.py . $(find docs/architecture -name '*.md')`
Expected: exit 0, with no `link` lines left.
- [ ] **Step 5: Commit.** `git add docs/architecture/README.md README.md && git commit -m "Add architecture library index"`

### Task 9: Independent review and final checks

**Files:**
- Modify: any file in `docs/architecture/` that the review finds wrong.

- [ ] **Step 1: Dispatch a reviewer who did not write the documents.** Give it the spec, this plan's Global Constraints and Review Focus, and the repository path. Ask it to compare each statement, value, diagram and quoted log line with the code at `HEAD`, and to read for undefined terms, words that are not approved, and copied text. It reports problems as `<file>: <problem>: <evidence>`.
- [ ] **Step 2: Fix every confirmed problem.** Check each one against the code first. Do not fix a report that the code does not support; note it for the owner.
- [ ] **Step 3: Run the checker on the whole library again.** Expected: exit 0.
- [ ] **Step 4: Run the plugin tests.** Run: `orca plugin test .`. Expected: all tests pass, 53 at the time of writing.
- [ ] **Step 5: Confirm only the allowed files changed.** Run: `git diff --stat main...HEAD`. Expected: files under `docs/` only, plus `README.md` with one added line.
- [ ] **Step 6: Commit the fixes.** `git commit -m "Fix architecture documents after review"`
- [ ] **Step 7: Tell the owner** that GitHub rendering is checked only after a push (Review Focus 2), and that they decide when to push.
