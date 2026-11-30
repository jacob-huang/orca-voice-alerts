# Orca integration

Level 3, technical. This page tells what the plugin declares to Orca, which Orca calls it uses, and how Orca runs it.

## What the manifest declares

`orca-plugin.json` is the manifest. Orca reads it to load the plugin and to show the approval. (code: orca-plugin.json)

| Field | Value | Meaning |
|---|---|---|
| `id` | `voice-alerts` | With the [publisher](../glossary.md#publisher), this makes the [plugin key](../glossary.md#plugin-key), such as `jacob-huang.voice-alerts`. |
| `engines.orca` | `>=1.4.272` | The oldest Orca that can run the plugin. It is the version on which the Voice list, the agent list call and the partly done rule were run. An older Orca keeps release 0.3.1, which the catalog still lists. |
| `execution` | `trusted-worker` | The code runs in its own Node.js process. See [trusted worker](../glossary.md#trusted-worker). |
| `pluginApi` | `1` | The version of Orca's plugin API. |
| `main` | `src/worker.ts` | The file that Orca loads. |
| `contributes.events` | `agent.status.changed` | The event that the worker gets. |
| `contributes.commands` | `voice-alerts.toggle-mute`, `voice-alerts.test`, `voice-alerts.next-output` | The three commands in Orca's command palette. |
| `contributes.statusBarItems` | `status` | The status bar item. It runs `voice-alerts.toggle-mute` when clicked. |
| `contributes.panels` | `sound`, shown as Voice Alerts | The panel in Orca's right sidebar, with the list of sound outputs. Its entry is `src/panel.tsx`, and Orca draws it with its own controls (`ui: components`). |
| `contributes.settings` | 17 settings | See [Settings](05-settings.md). |
| `capabilities` | `agent:read`, `workspace:read`, `settings:own`, `storage:own` | The access that the person approves. `storage:own` is the plugin's own store, which keeps the chosen sound output. |

An update that asks for more access waits for the person to approve it. More access means a new capability, command, status bar item or setting, or a higher execution level. (observed: Orca 1.4.261, 2026-11-17) (see RUNBOOK.md, Updates)

## Worker life cycle

```mermaid
sequenceDiagram
  participant O as Orca
  participant W as worker.ts

  O->>W: activate(orca)
  W->>W: removeStaleWavs(), removeStaleParts()
  W->>W: runnersFor(platform), withFallback()
  W->>W: start(orca, runner)
  W->>O: events.on("agent.status.changed")
  W->>O: commands.register (3 commands)
  W->>O: panels.handle (3 requests)
  W->>O: settings.get, then statusBar.update
  W->>W: download the chosen voice, if the machine lacks it
  Note over O,W: The worker now handles events and commands
  O->>W: deactivate()
  W->>W: cancel timers, stop speech, stop a download
```

`start` returns a stop function, and `deactivate` calls it. (code: worker.ts start deactivate)

Orca restarts the worker of a dev copy when a file in its folder changes. The grace period then applies again. (observed: Orca version not recorded; commit cfa6800, 2026-11-06)

## Calls from the worker to Orca

These are all the calls that the worker makes. (code: worker.ts start)

| Call | When | Purpose |
|---|---|---|
| `orca.events.on("agent.status.changed")` | At start | Gets each status event. |
| `orca.commands.register` | At start | Adds the mute command, the test command and the next-output command. |
| `orca.host.call("settings.get")` | At start, before each alert, each sentence, and each mute | Reads the current settings. |
| `orca.host.call("settings.set")` | On mute or unmute | Writes the `muted` setting. |
| `orca.panels.handle` | At start | Answers the panel's requests: `output.get`, `output.choose` and `voice.test`. |
| `orca.panels.post("output.changed")` | When the chosen sound output changed | Tells each open panel the new choice. |
| `orca.storage.get("output")` | Before each sentence, and for each request of the panel | Reads the chosen sound output. |
| `orca.storage.set("output")`, `orca.storage.delete("output")` | When the person chooses an output in the panel, or runs the next-output command | Keeps the choice, or removes it for the system's output. |
| `orca.settings.onDidChange` | At start | Hears each change of a setting, also one that the person makes in Settings. The worker then shows the new state in the status bar, and downloads a chosen voice that the machine lacks. |
| `orca.host.call("statusBar.update")` | At start, on mute, on the first speech failure, and before a sentence, after a setting change or after a download when the state changed | Shows **Voice on**, **Voice muted**, **Voice downloading**, **Voice missing** or **Voice failed**. |
| `orca.host.call("workspace.list")` | Before each alert that has a workspace id | Finds the workspace name and its host. |
| `orca.host.call("agents.list")` | Before each alert whose event has a terminal id or a session id | Finds the agent type and the title of a dispatched task. |
| `orca.api` | Before each `agents.list` call | Tells if the call can name a workspace. |
| `orca.log` | For events, sentences and errors | Writes the plugin log. |

From host API 1.10, `agents.list` takes a workspace id, and the worker gives it the event's. Before 1.10 the call lists only the focused workspace, so an agent in a different workspace has no row. The worker takes the row with the event's terminal id, or else its session id, and never chooses a row by its title. (code: worker.ts start listedAgent) (observed: Orca 1.4.272, host API 1.10, 2026-11-23)

## The status event

The worker uses these fields of `agent.status.changed`: `paneKey`, `terminalId`, `sessionId`, `state`, `workspaceId`, `workspaceListId`, `title`, `receivedAt`, `mainAgent.state` and `mainAgent.outcome`. (code: alerts.ts AgentStatusEvent)

The type `AgentStatusEvent` in `alerts.ts` lists only these fields. Orca's own type can have more.

## The workspace and its host

A folder's row in the workspace list has the event's `workspaceId` as its id. A worktree's row has the event's `workspaceListId`, and its name there is the branch, such as `main`. Thus the worker takes the name from a row only when the row's id is the `workspaceId`, and otherwise from the folder in the `workspaceId`. It takes the host from the row with either id. (code: worker.ts start workspaceOf) (observed: Orca 1.4.272, 2026-11-23)

The row's `hostId` is `local`, `ssh:` and an id, or `runtime:` and an id. Orca gives plugins no name for a remote host. Thus the worker speaks this machine's name for `local`, and "another machine" for all other hosts. This machine's name is the `computerAlias` setting when it has one and `machineName` is `alias`, and the host name if not. A workspace with no row counts as on this machine. The remote case is tested with stand-in data only. No remote workspace was in the list when this was written.

## The network

Orca has no capability for the network. A [trusted worker](../glossary.md#trusted-worker) can use it with the access of the person's user account. The worker uses it only for the download of a chosen voice, with the `fetch` of the Node.js that runs the worker. (code: download.ts downloadFile) (observed: Orca 1.4.282, Node.js 24.22.3 in its plugin host, 2026-11-29)

The release that added the download also added a setting. Thus each machine asked the person to approve that update. See decision [0018](../decisions/0018-download-the-chosen-voice.md).

## The reduced environment

Orca starts workers with a reduced set of environment variables. (observed: Orca version not recorded; commit 48ae20a, 2026-11-06) The plugin works around this in two ways:

- **macOS:** it starts `afplay` and `say` with absolute paths, `/usr/bin/afplay` and `/usr/bin/say`. (code: speaker.ts runnersFor createMacSay)
- **Linux:** it sets `XDG_RUNTIME_DIR` when it is missing. Without it, `spd-say` cannot reach the sound server and waits forever. (code: speaker.ts speechEnv)

Piper uses an absolute path on both platforms: `~/.local/share/piper/venv/bin/piper`. (code: speaker.ts PIPER_BIN)

## No build step

Orca [transpiles](../glossary.md#transpile) `src/worker.ts` and its imports when it loads the plugin. The repository has no `package.json` and no build output. (code: worker.ts) `tsconfig.json` is for type-checking in an editor only.

Next: [Status store](03-status-store.md)
