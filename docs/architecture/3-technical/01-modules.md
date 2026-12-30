# Modules

Level 3, technical. For developers who change code. This page shows each source module, what it exports, and what it imports.

## Import graph

```mermaid
flowchart TD
  worker["src/worker.ts<br/>Event intake, Controls, Settings"]
  alerts["src/alerts.ts<br/>Alert decider"]
  describe["src/describe.ts<br/>Sentence builder, Detail lookup"]
  details["src/details.ts<br/>Detail lookup"]
  message["src/message.ts<br/>Sentence builder"]
  speaker["src/speaker.ts<br/>Speech queue, Voice backends"]
  outputs["src/outputs.ts<br/>Voice backends"]
  download["src/download.ts<br/>Voice download"]
  panel["src/panel.tsx<br/>Controls"]
  protocol["src/protocol.ts<br/>types only"]
  transcript["src/transcript.ts<br/>Sentence builder"]
  orcaapi[["orca/worker<br/>types only"]]
  node[["node:fs, node:fs/promises, node:os, node:path,<br/>node:child_process, node:crypto, node:sqlite"]]

  worker --> alerts
  worker --> details
  worker --> describe
  worker --> speaker
  worker --> outputs
  worker --> download
  worker --> transcript
  worker --> message
  worker --> node
  worker -.-> orcaapi
  describe --> message
  describe -.-> alerts
  describe -.-> details
  describe -.-> transcript
  transcript --> node
  message -.-> alerts
  details --> node
  speaker --> node
  outputs --> speaker
  outputs --> node
  download --> node
  worker -.-> protocol
  panel -.-> protocol
  protocol -.-> outputs
```

Solid arrows import code. Dotted arrows import types only. Test files are not shown. `panel.tsx` imports no code of the plugin: it runs apart from the worker, and talks to it through Orca.

Only `worker.ts` uses the Orca API. Only `details.ts`, `speaker.ts`, `outputs.ts`, `transcript.ts` and `download.ts` read files or start processes. Only `download.ts` and `install.ts` use the network, and write files that stay. `worker.ts` uses `node:os` only for the host name. The other three modules are pure logic. (code: alerts.ts)

## The modules

### `src/worker.ts`

- **Logical parts:** Event intake, Controls, Settings.
- **Exports:** `activate` and `deactivate`, which Orca calls. Also `start`, which tests call with fakes.
- **Job:** connects all other parts to Orca. It registers the event handler, the three commands and the three requests of the panel, and keeps the status bar current: on, muted, voice downloading, voice missing or voice failed. It starts the install of Piper and the download of voices that the machine lacks. It keeps the chosen sound output in the plugin's own store, and before each sentence it finds the player's target for it. It listens for setting changes, so that the status bar shows a new choice of voice at once.
- **Tests:** `src/worker.test.ts`.

### `src/alerts.ts`

- **Logical part:** Alert decider.
- **Exports:** `createAlerts`, `phaseOf`, `nameFromId`, and the types `AgentState`, `AgentStatusEvent`, `AlertKind`.
- **Job:** keeps the phase of each pane, and starts an alert after the settle delay. See [Alert state machine](../2-logical/03-alert-state-machine.md).
- **Tests:** `src/alerts.test.ts`.

### `src/describe.ts`

- **Logical parts:** Sentence builder, Detail lookup.
- **Exports:** `createDescriber`, `isFresh`, and the types `SpokenSettings`, `ListedAgent` and `Workspace`.
- **Job:** collects the sentence parts for one alert. It reads details, retries until they are fresh, takes the agent's row from Orca's agent list, reads the agent's record of its turn, remembers titles and spoken messages, and applies the settings.
- **Tests:** `src/describe.test.ts`.

### `src/details.ts`

- **Logical part:** Detail lookup.
- **Exports:** `readDetails`, `pickEntry`, `pickDetails`, `questionFrom`, `statusDbPath`, `statusFilePath`, and the type `AgentDetails`.
- **Job:** reads one pane's entry from Orca's status store. See [Status store](03-status-store.md).
- **Note:** it loads `node:sqlite` only when the database exists. Thus a Node.js runtime without `node:sqlite` still starts. (code: details.ts readDbEntry)
- **Tests:** `src/details.test.ts`.

### `src/message.ts`

- **Logical part:** Sentence builder.
- **Exports:** `compose`, `firstSentence`, `speakableQuestion`, `cleanTitle`, `cleanTask`, `agentLabel`, `hostLabel`, `aliasLabel`, `subAgents`, `clockTime`.
- **Job:** turns raw text into words that are safe and clear to speak, and puts the parts into the fixed form.
- **Tests:** `src/message.test.ts`.

### `src/transcript.ts`

- **Logical part:** Sentence builder.
- **Exports:** `readTurnRecord`, `findTranscript`, `lastMessageIn`, `runningSubAgents`, `claudeDir`, and the type `TurnRecord`.
- **Job:** reads the Claude agent's own record of its turn: the message that ended it, and the number of subagents that are not finished. See [Claude transcript](08-claude-transcript.md).
- **Tests:** `src/transcript.test.ts`.

### `src/speaker.ts`

- **Logical parts:** Speech queue, Voice backends.
- **Exports:** `createSpeaker`, `createPiper`, `createMacSay`, `spdSay`, `withFallback`, `runnersFor`, `removeStaleWavs`, `modelName`, `modelFor`, `missingModel`, `PIPER_VOICES`, `DEFAULT_VOICE`, `SYSTEM_VOICE`, `PIPER_BIN`, `VOICES_DIR`, `lengthScale`, `wordsPerMinute`, `speechEnv`, and the type `SpeechRunner`.
- **Job:** speaks one sentence at a time, through Piper or the backup voice. See [Speech pipeline](04-speech-pipeline.md).
- **Tests:** `src/speaker.test.ts`, `src/platform.test.ts`.

### `src/outputs.ts`

- **Logical part:** Voice backends.
- **Exports:** `listOutputs`, `parseOutputs`, `findOutput`, `nextOutput`, `asOutput`, and the type `Output`.
- **Job:** lists the sound outputs of the machine with `pw-dump`, finds the chosen one among them, and gives the next one for the command that steps through them. See [Speech pipeline](04-speech-pipeline.md#the-sound-output).
- **Note:** only `listOutputs` starts a process. The other functions are pure logic.
- **Tests:** `src/outputs.test.ts`.

### `src/install.ts`

- **Exports:** `installPiper`, `PIPER_PACKAGE`, `PIP_WHEEL`, and the types `Run` and `InstallOptions`.
- **Job:** installs Piper into its own Python environment when the machine lacks it, with a pip that it downloads and checks (`PIP_WHEEL`).
- **Tests:** `src/install.test.ts`.

### `src/download.ts`

- **Logical part:** Voice download.
- **Exports:** `downloadVoice`, `downloadFile`, `createDownloader`, `filesOf`, `megabytes`, `removeStaleParts`, `VOICE_SOURCES`, `DownloadError`, and the types `VoiceFile`, `Source` and `DownloadOptions`.
- **Job:** downloads the two files of a Piper model into the voices folder, and keeps a file only when its size and its SHA-256 are the checked ones. `VOICE_SOURCES` has the address, the size and the SHA-256 of each file. See [Speech pipeline](04-speech-pipeline.md#the-download-of-a-missing-voice).
- **Note:** it uses the `fetch` of Node.js, so it needs no program and no package. It imports no other module of the plugin.
- **Tests:** `src/download.test.ts`.

### `src/panel.tsx`

- **Logical part:** Controls.
- **Exports:** the panel component as the default export, and `setup`, which Orca calls once before the first drawing.
- **Job:** draws the Voice Alerts panel in Orca's right sidebar: the list of the machine's sound outputs, a Refresh button, and a button for the test phrase. It asks the worker for the outputs when it starts, on Refresh, and every 3 seconds while it is shown. It sends the choice to the worker.
- **Note:** Orca draws the panel from the component tree, with its own controls. The panel has no access to the machine. Only the worker lists the outputs and keeps the choice.
- **Tests:** `src/panel.test.tsx`. `src/panel.check.ts` has the scenarios that `orca plugin check` draws.

### `src/protocol.ts`

- **Logical part:** Controls.
- **Exports:** the type `OutputState`. It also declares the requests `output.get`, `output.choose` and `voice.test`, and the event `output.changed`, for both sides.
- **Job:** states once what the panel and the worker say to each other.

## Other files

| File | Job |
|---|---|
| `orca-plugin.json` | The manifest: name, version, access, commands, status bar item, settings. See [Orca integration](02-orca-integration.md). |
| `orca-catalog.json` | The catalog that Orca installs and updates from. The release script writes it. |
| `scripts/release.py` | Makes a release. See [Release and update](06-release-and-update.md). |
| `scripts/test_release.py` | Tests for the release script. |
| `tsconfig.json` | Type-checking only. It extends the types that `orca plugin types` writes to `.orca/`. |

## Rules for changes

- Keep Orca calls in `worker.ts` and `panel.tsx`. Pass them into other modules as functions, so tests can replace them.
- Keep process and file access in `details.ts`, `transcript.ts`, `speaker.ts`, `outputs.ts` and `download.ts`.
- Keep network access in `download.ts` and `install.ts`. `download.ts` must ask only for the files in `VOICE_SOURCES`, and `install.ts` only for Piper at its fixed version.
- Add no build step. Orca [transpiles](../glossary.md#transpile) the TypeScript when it loads `src/worker.ts`. See decision [0010](../decisions/0010-no-build-step.md).
- The plugin uses only Node.js built-in modules today. A package would need an install step that the repository does not have.

Next: [Orca integration](02-orca-integration.md)
