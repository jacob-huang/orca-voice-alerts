# Settings

Level 3, technical. This page lists each setting, its default, and the code that reads it.

The source of the keys and defaults is `contributes.settings` in `orca-plugin.json`. The person changes them in Settings → Plugins → Voice Alerts. (code: orca-plugin.json)

## The settings

| Key | Type | Default | Effect | Read by |
|---|---|---|---|---|
| `muted` | boolean | `false` | Stops new alerts and the speech that plays. An alert that the plugin makes at that moment can still speak once. The status bar item changes it. | `worker.ts` `enabled`, `toggle-mute` |
| `needsInput` | boolean | `true` | Speaks when an agent needs input. | `worker.ts` `enabled` |
| `finished` | boolean | `true` | Speaks when an agent finishes. | `worker.ts` `enabled` |
| `failed` | boolean | `true` | Speaks when an agent fails. | `worker.ts` `enabled` |
| `speakTime` | boolean | `true` | Adds the When part. | `worker.ts` describer `settings` |
| `speakAgentType` | boolean | `true` | Adds the agent type to Who. | `worker.ts` describer `settings` |
| `speakTitle` | boolean | `true` | Adds the pane title to Who. | `worker.ts` describer `settings` |
| `speakWhat` | boolean | `true` | Adds the What part. | `worker.ts` describer `settings` |
| `rate` | integer, -100 to 100 | `0` | Speech rate. See [Speech pipeline](04-speech-pipeline.md#the-rate). | `worker.ts` speaker `voice` |
| `volume` | integer, 0 to 100 | `100` | Volume of the alerts only, not of the system. See [Speech pipeline](04-speech-pipeline.md#the-volume). | `worker.ts` speaker `voice` |

No setting turns off the Where part or the How part.

## How the code reads settings

- The worker calls `settings.get` each time it needs a value. It keeps no copy. Thus a change applies to the next alert, with no restart. (code: worker.ts start readSettings)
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
