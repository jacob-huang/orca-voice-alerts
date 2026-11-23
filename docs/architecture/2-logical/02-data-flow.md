# Data flow

Level 2, logical system. This page follows one alert through the parts, and lists the data that each part makes and uses.

## One alert, from event to sound

The example: an agent asks a question, and the person has all settings at their defaults.

```mermaid
sequenceDiagram
  participant O as Orca
  participant I as Event intake
  participant D as Alert decider
  participant B as Sentence builder
  participant L as Detail lookup
  participant Q as Speech queue
  participant V as Voice backends

  O->>I: agent.status.changed (state blocked)
  I->>I: log the event, keep the title
  I->>D: event
  D->>D: phase needsInput, start the 1.5 s timer
  Note over D: the phase stays the same for 1.5 s
  D->>O: settings.get
  O-->>D: needsInput on, not muted
  D->>B: needsInput, event
  par
    B->>O: workspace.list
    O-->>B: workspace name and host
  and
    B->>O: settings.get
    O-->>B: sentence parts that are on
  and
    B->>O: agents.list
    O-->>B: agent type, dispatched task
  end
  loop up to 4 reads, 700 ms apart
    B->>L: pane key
    L-->>B: details, or nothing
  end
  opt finished, partly done or failed, for a Claude agent
    B->>B: read the agent's record of the turn
  end
  B->>B: make the sentence
  B-->>D: sentence
  D->>Q: sentence, and log "say: ..."
  Q->>O: settings.get (rate, volume)
  Q->>V: sentence, rate, volume
  V-->>Q: done, or an error
```

## Steps that need a note

- **The settle timer.** The Alert decider starts a timer for 1.5 seconds. A new phase for the same pane cancels it. (code: alerts.ts createAlerts)
- **The agent list.** The Sentence builder asks Orca for the agents of the event's workspace, once for each alert. It takes the row with the event's terminal id, or else its session id. (code: worker.ts start listedAgent)
- **The detail reads.** The Sentence builder reads once, and then up to 3 more times, 700 ms apart. It stops when the details are fresh. (code: describe.ts createDescriber)
- **The agent's record.** After the detail reads, the Sentence builder reads the Claude agent's transcript when the details gave no message, and always for a partly done alert. See [Claude transcript](../3-technical/08-claude-transcript.md). (code: describe.ts describe; transcript.ts readTurnRecord)
- **Another machine.** If the workspace is on another machine and the setting is off, the Sentence builder returns no sentence, before the detail reads. (code: describe.ts describe)
- **The rate and the volume.** The Speech queue reads both settings just before it speaks each sentence. (code: speaker.ts createSpeaker)

## Data items

| Item | Made by | Used by | Notes |
|---|---|---|---|
| `paneKey` | Orca, in the event | All parts | Keys the phase, the title and the details. |
| `state` | Orca, in the event | Alert decider, Sentence builder | `working`, `blocked`, `waiting` or `done`. It is the state of the pane, with its subagents. |
| `mainAgent.state`, `mainAgent.outcome` | Orca, in the event | Alert decider | The outcome tells finished from failed and from stopped. A main agent that is done in a pane that is not done is partly done. |
| `title` | Orca, in the event | Sentence builder | The pane title. The builder cleans it, and keeps the last useful one. |
| `workspaceId` | Orca, in the event | Sentence builder | Gives the Where part when the workspace list has no name. Names the workspace for the agent list. |
| `workspaceListId` | Orca, in the event | Sentence builder | Finds the workspace's row in the workspace list, which has its host. |
| `terminalId`, `sessionId` | Orca, in the event | Sentence builder | Find the agent's row in Orca's agent list. |
| Agent list row | Orca, from `agents.list` | Sentence builder | The agent type, and the title of a dispatched task. |
| Turn record | Claude's files, read by `transcript.ts` | Sentence builder | The message that ended the turn, and the number of subagents that are not finished. |
| `receivedAt` | Orca, in the event and the store | Detail lookup | Decides if details are fresh. |
| Phase | Alert decider | Alert decider | One for each pane, kept in memory. |
| Details | Detail lookup | Sentence builder | Agent type, last message, question, tool, and stop flags. The agent type is used only when the agent list gives none. |
| Sentence parts | Sentence builder | Sentence builder | When, Who, Where, Host, How, Task, What, Rest. |
| Sentence | Sentence builder | Speech queue, plugin log | Plain text that starts with the time or a word, never with `-`. |

For the meaning of each setting, see [Settings](../3-technical/05-settings.md).

## What the parts keep in memory

| Part | It keeps | It forgets when |
|---|---|---|
| Alert decider | The phase and the settle timer of each pane | The worker stops |
| Sentence builder | The last useful title of each pane, and the last message that it read out for each pane | The worker stops |
| Speech queue | Up to 4 waiting sentences | The person mutes, or the worker stops |

The plugin itself writes only short sound files to disk. It removes each file after its sentence. Orca keeps the log and the settings. (code: speaker.ts createPiper)

Next: [Alert state machine](03-alert-state-machine.md)
