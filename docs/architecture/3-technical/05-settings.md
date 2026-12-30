# Settings

Level 3, technical. This page lists each setting, its default, and the code that reads it.

The source of the keys and defaults is `contributes.settings` in `orca-plugin.json`. The person changes them in Settings → Plugins → Voice Alerts. (code: orca-plugin.json)

## The settings

| Key | Type | Default | Effect | Read by |
|---|---|---|---|---|
| `muted` | boolean | `false` | Stops new alerts and the speech that plays. An alert that the plugin makes at that moment can still speak once. The status bar item changes it. | `worker.ts` `enabled`, `toggle-mute` |
| `needsInput` | boolean | `true` | Speaks when an agent needs input. | `worker.ts` `enabled` |
| `partlyDone` | boolean | `true` | Shown as **Announce informational progress (partly done)**. Speaks when the main agent stops while its subagents still run. This alert is information only: nothing needs the person yet. | `worker.ts` `enabled` |
| `finished` | boolean | `true` | Speaks when an agent completes, with nothing left in progress. | `worker.ts` `enabled` |
| `failed` | boolean | `true` | Speaks when an agent fails. | `worker.ts` `enabled` |
| `speakTime` | boolean | `true` | Adds the When part. | `worker.ts` describer `settings` |
| `speakAgentType` | boolean | `true` | Says the agent type in Who. When it is off, Who is "An agent". | `worker.ts` describer `settings` |
| `speakTitle` | boolean | `true` | Adds the Task part: the title of the dispatched task, or else the pane title. | `worker.ts` describer `settings` |
| `speakHost` | boolean | `true` | Adds the Host part. | `worker.ts` describer `settings` |
| `computerAlias` | text, 40 characters at most | empty | A name to say for this machine in place of its host name. Empty, or with nothing to say in it, the host name is said. It has no effect when `speakHost` is off, and none for a workspace on a different machine. | `worker.ts` `localName`, `message.ts aliasLabel` |
| `machineName` | text, one of `alias`, `hostname` | `alias` | The name that is said for this machine. `alias`: the computer alias, or the host name when no alias is set. `hostname`: the host name, and the alias is kept for later. | `worker.ts` `localName` |
| `announceRemote` | boolean | `false` | Speaks also for agents on other machines that this Orca reaches. Off, each machine speaks only for its own agents. | `worker.ts` describer `settings` |
| `speakWhat` | boolean | `true` | Adds the What part. | `worker.ts` describer `settings` |
| `voice` | text, one of `ryan`, `lessac-high`, `ljspeech`, `cori`, `mei`, `lessac`, `amy`, `system` | `ryan` | The voice. Orca shows each Piper voice with its quality, and System voice last. See [Speech pipeline](04-speech-pipeline.md#the-voice). | `worker.ts` speaker `voice` |
| `installPiper` | boolean | `true` | Shown as **Install Piper**. Installs Piper when the machine lacks it, unless the system voice is chosen. | `worker.ts` `fetchMissing` |
| `downloadVoices` | boolean | `true` | Shown as **Download missing voices**. Downloads the Piper voices that the machine lacks, the chosen one first. With this and `installPiper` off, the plugin makes no request on the network. See [Speech pipeline](04-speech-pipeline.md#the-download-of-a-missing-voice). | `worker.ts` `fetchMissing` |
| `rate` | integer, -100 to 100 | `0` | Speech rate. See [Speech pipeline](04-speech-pipeline.md#the-rate). | `worker.ts` speaker `voice` |
| `volume` | integer, 0 to 100 | `100` | Volume of the alerts only, not of the system. See [Speech pipeline](04-speech-pipeline.md#the-volume). | `worker.ts` speaker `voice` |

No setting turns off the Where part or the How part.

The sound output is not a setting. A setting can show a list only if the manifest names each value, and the sound outputs differ on each machine. The person chooses the output in the Voice Alerts panel, and the plugin keeps the choice in its own store. See [Speech pipeline](04-speech-pipeline.md#the-sound-output).

## How the code reads settings

- The worker calls `settings.get` each time it needs a value. It keeps no copy. Thus a change applies to the next alert, with no restart. (code: worker.ts start readSettings)
- The worker also listens for setting changes with `orca.settings.onDidChange`. It uses the change to bring the status bar up to date, and to start the download of a chosen voice that is not on the machine. (code: worker.ts start fetchMissing)
- A missing value counts as the default. The code tests `!== false` for settings that are on by default, and `=== true` for `muted`. (code: worker.ts start)
- The alert kind is also the setting key. `enabled(kind)` reads `settings[kind]`. Thus a new alert kind needs a setting with the same key. (code: worker.ts start enabled)

## Rules for a new setting

1. Add it to `contributes.settings` in `orca-plugin.json`, with a title, a type and a default.
2. Read it in `worker.ts`, where the other settings are read.
3. Pass its value into the pure modules as data, not as an Orca call.
4. Add a test that changes it.

Orca counts a new setting as more access. Thus an update with a new setting waits on every machine until the person approves it. Orca 1.4.261 held the 0.3.0 update for the reason "new settings". (observed: Orca 1.4.261, 2026-11-17; see RUNBOOK.md, Updates)

Plan new settings with care. If possible, put several new settings into one release, so people approve only once.

For a complete procedure, see [Add or change an alert](../guides/add-or-change-an-alert.md).

Next: [Release and update](06-release-and-update.md)
