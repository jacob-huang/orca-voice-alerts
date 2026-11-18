# Orca integration

Level 3, technical. This page tells what the plugin declares to Orca, which Orca calls it uses, and how Orca runs it.

## What the manifest declares

`orca-plugin.json` is the manifest. Orca reads it to load the plugin and to show the approval. (code: orca-plugin.json)

| Field | Value | Meaning |
|---|---|---|
| `id` | `voice-alerts` | With the [publisher](../glossary.md#publisher), this makes the [plugin key](../glossary.md#plugin-key), such as `jacob-huang.voice-alerts`. |
| `engines.orca` | `>=1.4.248` | The oldest Orca that can run the plugin. |
| `execution` | `trusted-worker` | The code runs in its own Node.js process. See [trusted worker](../glossary.md#trusted-worker). |
| `pluginApi` | `1` | The version of Orca's plugin API. |
| `main` | `src/worker.ts` | The file that Orca loads. |
| `contributes.events` | `agent.status.changed` | The event that the worker gets. |
| `contributes.commands` | `voice-alerts.toggle-mute`, `voice-alerts.test` | The two commands in Orca's command palette. |
| `contributes.statusBarItems` | `status` | The status bar item. It runs `voice-alerts.toggle-mute` when clicked. |
| `contributes.settings` | 10 settings | See [Settings](05-settings.md). |
| `capabilities` | `agent:read`, `workspace:read`, `settings:own` | The access that the person approves. |

An update that asks for more access waits for the person to approve it. More access means a new capability, command, status bar item or setting, or a higher execution level. (observed: Orca 1.4.261, 2026-11-17) (see RUNBOOK.md, Updates)

## Worker life cycle

```mermaid
sequenceDiagram
  participant O as Orca
  participant W as worker.ts

  O->>W: activate(orca)
  W->>W: removeStaleWavs()
  W->>W: runnersFor(platform), withFallback()
  W->>W: start(orca, runner)
  W->>O: events.on("agent.status.changed")
  W->>O: commands.register (2 commands)
  W->>O: settings.get, then statusBar.update
  Note over O,W: The worker now handles events and commands
  O->>W: deactivate()
  W->>W: cancel timers, stop speech
```

`start` returns a stop function, and `deactivate` calls it. (code: worker.ts start deactivate)

Orca restarts the worker of a dev copy when a file in its folder changes. The grace period then applies again. (observed: Orca version not recorded; commit cfa6800, 2026-11-06)

## Calls from the worker to Orca

These are all the calls that the worker makes. (code: worker.ts start)

| Call | When | Purpose |
|---|---|---|
| `orca.events.on("agent.status.changed")` | At start | Gets each status event. |
| `orca.commands.register` | At start | Adds the mute command and the test command. |
| `orca.host.call("settings.get")` | At start, before each alert, each sentence, and each mute | Reads the current settings. |
| `orca.host.call("settings.set")` | On mute or unmute | Writes the `muted` setting. |
| `orca.host.call("statusBar.update")` | At start, on mute, and on the first speech failure | Shows **Voice on**, **Voice muted** or **Voice failed**. |
| `orca.host.call("workspace.list")` | Before each alert that has a workspace id | Finds the workspace name. |
| `orca.log` | For events, sentences and errors | Writes the plugin log. |

## The status event

The worker uses these fields of `agent.status.changed`: `paneKey`, `state`, `workspaceId`, `title`, `receivedAt`, `mainAgent.state` and `mainAgent.outcome`. (code: alerts.ts AgentStatusEvent)

The type `AgentStatusEvent` in `alerts.ts` lists only these fields. Orca's own type can have more.

## The reduced environment

Orca starts workers with a reduced set of environment variables. (observed: Orca version not recorded; commit 48ae20a, 2026-11-06) The plugin works around this in two ways:

- **macOS:** it starts `afplay` and `say` with absolute paths, `/usr/bin/afplay` and `/usr/bin/say`. (code: speaker.ts runnersFor createMacSay)
- **Linux:** it sets `XDG_RUNTIME_DIR` when it is missing. Without it, `spd-say` cannot reach the sound server and waits forever. (code: speaker.ts speechEnv)

Piper uses an absolute path on both platforms: `~/.local/share/piper/venv/bin/piper`. (code: speaker.ts PIPER_BIN)

## No build step

Orca [transpiles](../glossary.md#transpile) `src/worker.ts` and its imports when it loads the plugin. The repository has no `package.json` and no build output. (code: worker.ts) `tsconfig.json` is for type-checking in an editor only.

Next: [Status store](03-status-store.md)
