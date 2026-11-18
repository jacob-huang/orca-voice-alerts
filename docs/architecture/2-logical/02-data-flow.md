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
    O-->>B: workspace name
  and
    B->>O: settings.get
    O-->>B: sentence parts that are on
  end
  loop up to 4 reads, 700 ms apart
    B->>L: pane key
    L-->>B: details, or nothing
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
- **The detail reads.** The Sentence builder reads once, and then up to 3 more times, 700 ms apart. It stops when the details are fresh. (code: describe.ts createDescriber)
- **The rate and the volume.** The Speech queue reads both settings just before it speaks each sentence. (code: speaker.ts createSpeaker)

## Data items

| Item | Made by | Used by | Notes |
|---|---|---|---|
| `paneKey` | Orca, in the event | All parts | Keys the phase, the title and the details. |
| `state` | Orca, in the event | Alert decider, Sentence builder | `working`, `blocked`, `waiting` or `done`. |
| `mainAgent.state`, `mainAgent.outcome` | Orca, in the event | Alert decider | The outcome tells finished from failed and from stopped. |
| `title` | Orca, in the event | Sentence builder | The pane title. The builder cleans it, and keeps the last useful one. |
| `workspaceId` | Orca, in the event | Sentence builder | Gives the Where part when the workspace list has no name. |
| `receivedAt` | Orca, in the event and the store | Detail lookup | Decides if details are fresh. |
| Phase | Alert decider | Alert decider | One for each pane, kept in memory. |
| Details | Detail lookup | Sentence builder | Agent type, last message, question, tool, and stop flags. |
| Sentence parts | Sentence builder | Sentence builder | When, Who, Where, How, What. |
| Sentence | Sentence builder | Speech queue, plugin log | Plain text that starts with the time or a word, never with `-`. |

For the meaning of each setting, see [Settings](../3-technical/05-settings.md).

## What the parts keep in memory

| Part | It keeps | It forgets when |
|---|---|---|
| Alert decider | The phase and the settle timer of each pane | The worker stops |
| Sentence builder | The last useful title of each pane | The worker stops |
| Speech queue | Up to 4 waiting sentences | The person mutes, or the worker stops |

The plugin itself writes only short sound files to disk. It removes each file after its sentence. Orca keeps the log and the settings. (code: speaker.ts createPiper)

Next: [Alert state machine](03-alert-state-machine.md)
