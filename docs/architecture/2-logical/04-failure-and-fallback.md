# Failure and fallback

Level 2, logical system. For maintainers. This page shows what the plugin does when a part fails, and what the person sees or hears.

The rule for all chains: a failure costs as little as possible. A speech failure is never silent. Some small failures, such as a failed workspace list, leave no log line. (code: worker.ts start workspaceName)

## Speech

```mermaid
flowchart TD
  start["Speak a sentence"] --> piper{"Piper and the player work?"}
  piper -->|Yes| ok1(["The person hears Piper"])
  piper -->|No| stopped{"Did the person stop the speech?"}
  stopped -->|Yes| quiet(["Silent, no fallback"])
  stopped -->|No| backup{"Does the system voice work?"}
  backup -->|Yes| ok2(["The person hears the system voice"])
  backup -->|No| failed(["Status bar shows Voice failed"])
```

| Failure | The person gets | Log line |
|---|---|---|
| Piper, its voice model, or the player fails | The same sentence in the system voice | `Piper failed, using the system voice: <error>`, once only |
| The chosen Piper voice is not on this machine, or only half of it is | The same sentence in the system voice, and **Voice downloading** in the status bar while the plugin downloads the voice. Then Piper speaks. | `downloading the voice <model>`, then `voice downloaded: <model>`. For each sentence meanwhile: `voice missing: <model file> is being downloaded, so the system voice speaks` |
| The download of the voice fails | The same sentence in the system voice, and **Voice missing** in the status bar, with the reason in its tooltip. The worker tries again at a later sentence or setting change, 10 minutes later or more. | `voice download failed: <model>: <reason>` |
| A downloaded file is not the checked one | As above, but the worker does not try again until it starts again. The file is deleted. | `voice download failed: <model>: <file> is not the checked file, so it is not kept` |
| The machine has no Piper | The plugin installs it, and the status bar shows **Piper installing**. If that fails or is off, the system voice speaks, and the status bar shows **Voice missing**. The worker asks again at each sentence or setting change, with no wait. | `cannot download the voice <model>: Piper is not installed on this machine` |
| Linux has no `pw-play` | The system voice speaks, if the machine has `spd-say`. The status bar shows **Sound player missing** with the command that installs it, and **Voice failed** does not replace it. | `sound player missing: …` |
| The voice is not on this machine, and **Download missing voices** is off | The same sentence in the system voice, and **Voice missing** in the status bar until the voice is there or another is chosen | `voice missing: <model file> is not downloaded on this machine, so the system voice speaks` for each sentence |
| The chosen sound output is not on the machine now, for example a headset that is off | The same sentence on the system's sound output. The panel shows the output as not connected. | `sound output: <output> is not connected now, so the alerts play on the system's sound output.`, once until it changes |
| The sound outputs cannot be listed | The same sentence on the system's sound output. The panel says that it could not list them. | `could not list the sound outputs: <error>`, once for each reason |
| A sound output is chosen, but the platform or the system voice cannot use it | The same sentence on the system's sound output. The panel says why. | `sound output: Voice Alerts can choose a sound output on Linux only. …` or `sound output: The system voice always plays on the system's sound output. …`, once until it changes |
| The system voice also fails | No sound, and **Voice failed** in the status bar | `speech failed: <error>` for each sentence |
| A process does not end | The process stops after 5 minutes. If it was Piper or its player, the system voice speaks. | the error of the stopped process |

The status bar shows **Voice failed** only once. Mute and unmute clear it. (code: worker.ts start toggle-mute) **Voice missing** and **Voice downloading** are checked at start, on unmute, before each sentence, when a setting changes and when a download ends. They are not shown while the plugin is muted or shows **Voice failed**. A download still runs then. The worker sends one status bar update at a time. If Orca refuses an update, the worker sends it again at the next check. (code: worker.ts start showStatus applyStatus) The next sentence in the queue still plays after a failure. (code: speaker.ts createSpeaker)

## Details from the status store

```mermaid
flowchart TD
  read["Read details for a pane"] --> db{"Does last-status.db exist?"}
  db -->|Yes| dbread{"Can the plugin read it?"}
  dbread -->|Yes| row{"Does the pane have a row?"}
  row -->|Yes| entry["Use the database entry"]
  row -->|No| none
  dbread -->|No| json["Try last-status.json"]
  db -->|No| json
  json --> jsonok{"Can the plugin read the pane's entry?"}
  jsonok -->|Yes| entry2["Use the JSON entry"]
  jsonok -->|No| none["No details"]
  entry --> fresh{"Fresh?"}
  entry2 --> fresh
  fresh -->|Yes| full(["Full sentence"])
  fresh -->|"No, after 4 reads"| part(["Sentence without What"])
  none --> part
```

| Failure | The person gets | Log line |
|---|---|---|
| The database cannot be read | Details from the JSON file if it exists. Otherwise a sentence without What. The agent type stays if Orca's agent list has it. | `could not read Orca's status database, so alerts leave out What and can leave out the agent type: <error>`, once only |
| The details are not fresh | A sentence without What, unless the Claude agent's transcript has the message that ended the turn. The agent type stays if Orca's agent list or an older entry has it. | `no fresh details for <pane key>`, with `: file has <state>` when an older entry exists |
| No store, or no entry for the pane | A sentence without What, unless the Claude agent's transcript has the message. The agent type stays if Orca's agent list has it. | `no fresh details for <pane key>` |
| The Claude agent's transcript is missing, cannot be read, or does not end with a message | A sentence without What, unless fresh details have it. A partly done alert says "Still in progress: sub-agents" with no number. | None |
| The workspace list fails, or does not have the workspace | The workspace name from the workspace id. The agent counts as on this machine. | None |
| Orca's agent list fails, or does not have the agent | The agent type from the status store, if an entry has it. The Task part from the pane title. | None |

When the database exists, the plugin does not use an old JSON file. The database is then the current record. (code: details.ts readDetails)

## Workspace name

The Sentence builder asks Orca for the workspace list. If that fails, it uses the folder name from the [workspace id](../glossary.md#workspace-id). This also applies when the list does not have the workspace. Some live workspaces are missing from the list. (observed: Orca version not recorded; commit cfa6800, 2026-11-06)

## Other failures

| Failure | The person gets | Log line |
|---|---|---|
| Settings cannot be read at start | The status bar may show the wrong mute state | `could not read settings: <error>` |
| The panel cannot reach the worker | The panel shows "Voice Alerts did not answer" with the error. Alerts are not affected. | None |
| Any other error while the plugin makes an alert | No alert for that event | `alert failed: <error>` |
| The worker stopped during a Piper sentence | Nothing. At a later start, the worker removes the sound files that are more than 11 minutes old. | `removed <n> leftover speech file(s)` |
| The worker stopped during a download | The download stops, and its part file is removed. If the worker was killed, a later start removes part files that are more than 10 minutes old. The voice is downloaded again from its start. | `removed <n> leftover download file(s)` |

The worker removes only its own sound files, and only those older than 11 minutes. A file of that age cannot still play. (code: speaker.ts removeStaleWavs STALE_WAV_MS)

For each symptom and its fix, see [RUNBOOK.md, Troubleshooting](../../../RUNBOOK.md#troubleshooting).

Next: [Privacy and safety](05-privacy-and-safety.md)
