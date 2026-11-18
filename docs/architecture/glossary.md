# Glossary

These are the terms that the architecture documents use. Each term has one meaning only. The terms are in alphabetical order.

### Agent

A coding program that runs in an Orca pane, for example Claude, Codex or Pi. The plugin speaks a known type by name. (code: message.ts AGENT_LABELS)

### Alert kind

The type of an alert: `needsInput`, `finished` or `failed`. Each kind has its own setting to turn it on or off. (code: alerts.ts AlertKind)

### Approval fingerprint

A code that Orca prints when a plugin, a release or a catalog needs approval. The approval applies only to the files and the access that the fingerprint identifies. (see RUNBOOK.md, 5. Install the plugin)

### Backup voice

The voice that speaks when the primary voice fails. It is `spd-say` on Linux and `say` on macOS. (code: speaker.ts runnersFor)

### Capability

An access right that the plugin manifest asks for. Voice Alerts asks for `agent:read`, `workspace:read` and `settings:own`. (code: orca-plugin.json capabilities)

### Catalog

A file that tells Orca which plugins it can install by name, and which releases each plugin has. This repository is its own catalog, in `orca-catalog.json`. (code: orca-catalog.json)

### Content hash

A hash of the plugin's files at the commit of a release. The catalog lists it with each release. (code: orca-catalog.json)

### Details

The data that Orca's status store holds about a pane, in addition to the status event. They include the state, the time, the agent type, the last message, the question and the tool name. (code: details.ts AgentDetails)

### Dev copy

A copy of the plugin that Orca loads from a folder with `orca plugin dev load`. Its plugin key is `local.voice-alerts`. Orca does not update it. (see RUNBOOK.md, 5. Install the plugin)

### Fresh details

Details that agree with the status event. The state must be the same, and the details must be no more than 2 seconds older than the event. (code: describe.ts isFresh)

### Grace period

The first 5 seconds after the worker starts. During this time, the plugin records each pane's phase but does not speak. (code: alerts.ts createAlerts)

### Host call

A request from the worker to Orca, made with `orca.host.call`. Examples are `settings.get` and `statusBar.update`. (code: worker.ts start)

### Installed copy

A copy of the plugin that Orca installs from the catalog. Its plugin key is `jacob-huang.voice-alerts`. Orca updates it when a new release is listed. (see RUNBOOK.md, Updates; see RUNBOOK.md, 5. Install the plugin)

### Main agent

The top agent in a pane, which the status event gives in its `mainAgent` field. When the event has this field, the plugin uses its state and not the pane state. (code: alerts.ts phaseOf)

### Outcome

The reason why a main agent's turn ended, in `mainAgent.outcome`. The plugin knows `failure`, `cancellation`, `interruption` and `superseded`. (code: alerts.ts phaseOf)

### Pane

One area in an Orca workspace that holds a terminal or a chat session. An agent runs in a pane.

### Pane key

The text that identifies a pane in status events and in the status store. Chat sessions have pane keys that start with `structured-agent-session-`. (observed: Orca 1.4.261, 2026-11-17)

### Phase

The plugin's record of a pane: `working`, `needsInput`, `finished`, `failed` or `silent`. The plugin speaks only when the phase changes. (code: alerts.ts phaseOf)

### Plugin key

The name that Orca uses for an installed plugin: the publisher, a dot, and the plugin `id`. An example is `jacob-huang.voice-alerts`. (see RUNBOOK.md, Runbook: install Voice Alerts on another machine)

### Primary voice

The voice that the plugin tries first: Piper with the Ryan voice model. Piper writes a sound file, and a player plays it. (code: speaker.ts createPiper)

### Publisher

The owner of the catalog's repository, in lower case. It is the first part of the plugin key. (code: scripts/release.py release)

### Release

A version of the plugin with a Git tag such as `v0.2.1`. The catalog lists each release with its commit and content hash. (code: scripts/release.py)

### Sentence part

One part of the spoken sentence: When, Who, Where, How or What. Who is the agent type and the title. The plugin drops each empty part. (code: message.ts compose)

### Session boundary

A flag, `sessionBoundary`, in a pane's details. When it is true, the plugin stays silent. Orca does not document what sets it. (code: details.ts pickEntry; describe.ts describe)

### Settle delay

The time that a new phase must stay the same before the plugin speaks: 1.5 seconds. A short permission prompt or a turn boundary thus stays silent. (code: alerts.ts createAlerts)

### Speech runner

An object that speaks one phrase with a given rate and volume, and can stop it. Each voice is a speech runner. (code: speaker.ts SpeechRunner)

### Stale details

Details that are not fresh details. The plugin uses only the agent type from them, because the type does not change. (code: describe.ts describe)

### Status store

The record where Orca keeps the last status of each pane. Orca does not document it. Orca 1.4.261 and later use `last-status.db`, and older versions use `last-status.json`. (code: details.ts readDetails)

### Subagent

An agent that a main agent starts to do part of its work. When a subagent finishes, the plugin does not say that the main agent finished. (code: alerts.ts phaseOf)

### Title

The pane title that Orca sends in the status event. The manifest calls it "The task name shown on its terminal tab." The plugin cleans it before it speaks it. (code: message.ts cleanTitle; orca-plugin.json speakTitle)

### Transpile

To change TypeScript into JavaScript. Orca transpiles `src/worker.ts` when it loads the plugin, so the plugin has no build step. (code: worker.ts)

### Trusted worker

The execution level `trusted-worker`. The plugin's code runs in a separate Node.js process, with the access of the person's user account. (code: orca-plugin.json execution) (see RUNBOOK.md, 5. Install the plugin)

### Turn

One cycle of an agent's work: it gets a request, works, and stops. A turn boundary is the moment when one turn ends and the next starts.

### What

The last sentence part. It is the agent's question, the first useful sentence of its last message, or the tool it wants. (code: describe.ts describe)

### Workspace

An Orca folder or worktree where agents run. The plugin speaks its name as the Where part of the sentence.

### Workspace id

The text that identifies a workspace. It ends with `::` and the folder path, so the plugin can take the folder name from it. (code: alerts.ts nameFromId)
