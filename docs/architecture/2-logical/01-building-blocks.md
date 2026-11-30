# Building blocks

Level 2, logical system. For feature developers and maintainers. This page shows the logical parts of the plugin, and the rules that each part must keep.

## Parts and connections

```mermaid
flowchart LR
  orca[("Orca")]
  store[("Status store")]
  record[("Claude's record<br/>of the turn")]

  subgraph plugin["Voice Alerts worker"]
    intake["Event intake"]
    decider["Alert decider"]
    lookup["Detail lookup"]
    builder["Sentence builder"]
    queue["Speech queue"]
    voices["Voice backends<br/>primary and backup"]
    fetcher["Voice download"]
    controls["Controls<br/>mute, test phrase, status bar"]
    settings["Settings"]
  end

  orca -->|"status events"| intake
  intake -->|"pane, state, title"| decider
  intake -->|"titles"| builder
  decider -->|"alert kind, event"| builder
  store -->|"details"| lookup
  lookup -->|"details"| builder
  record -->|"last message, running subagents"| builder
  orca -->|"workspace names and hosts, agent list"| builder
  builder -->|"sentence"| decider
  decider -->|"sentence"| queue
  queue -->|"one phrase at a time"| voices
  fetcher -->|"model files"| voices
  settings -.-> fetcher
  orca -->|"commands"| controls
  controls -->|"stop"| queue
  controls -->|"status bar text"| orca
  settings -.->|"on or off, parts, rate, volume"| decider
  settings -.-> builder
  settings -.-> queue
  orca -.->|"setting values"| settings
```

Solid arrows carry data for one alert. Dotted arrows carry settings, which each part reads when it needs them.

## Duties and rules

| Part | Duty | Rules it must keep |
|---|---|---|
| Event intake | Receive each status event, log it, and pass it on. | Never make a host call for each event. Keep the title of each pane while the agent runs. |
| Alert decider | Find the phase of each pane, and decide if an alert is due. | Speak only on a change of phase. Ignore events in the grace period. Wait for the settle delay. Let the main agent's state win. Call the pane finished only when the pane state is done too. |
| Detail lookup | Read the pane's details from Orca's status store. | Read only. Any fault costs the details, never the alert. Prefer the database to the JSON file. |
| Sentence builder | Collect the sentence parts and make the spoken text. | Take the agent type from Orca's agent list first. Use only fresh details for What, or the message that ended the turn. Stay silent for an agent on another machine, unless the setting is on. Never speak tool input. Drop each empty part. Stay silent if the person stopped the agent. |
| Speech queue | Speak sentences one at a time, in order. | Keep at most 4 waiting. Drop the oldest when full. Stop at once on mute. |
| Voice backends | Turn text into sound. | Start no shell. Try the primary voice first, then the backup voice. Do not use the backup voice after a stop. |
| Voice download | Download the files of the chosen Piper voice when the machine lacks them. | Use only the sources that are fixed in the code. Keep a file only when its size and its SHA-256 are the checked ones. Never replace a file. Never make an alert wait. Download nothing while the setting is off. |
| Controls | Mute and unmute, say a test phrase, and show the state in the status bar. | Show a failure once on screen, then only in the log. |
| Settings | Give the current value of each setting. | Read values when needed, so changes apply without a restart. |

## Where each part is in the code

| Part | Module | Main function | Tests |
|---|---|---|---|
| Event intake | `src/worker.ts` | `start`, the `agent.status.changed` handler | `src/worker.test.ts` |
| Alert decider | `src/alerts.ts` | `createAlerts`, `phaseOf` | `src/alerts.test.ts` |
| Detail lookup | `src/details.ts`, `src/describe.ts` | `readDetails`, `isFresh` | `src/details.test.ts`, `src/describe.test.ts` |
| Sentence builder | `src/describe.ts`, `src/message.ts` | `createDescriber`, `compose` | `src/describe.test.ts`, `src/message.test.ts` |
| Speech queue | `src/speaker.ts` | `createSpeaker` | `src/speaker.test.ts` |
| Voice backends | `src/speaker.ts`, `src/outputs.ts` | `createPiper`, `createMacSay`, `spdSay`, `withFallback`, `runnersFor`, `listOutputs`, `findOutput` | `src/speaker.test.ts`, `src/platform.test.ts`, `src/outputs.test.ts` |
| Voice download | `src/download.ts`, `src/worker.ts` | `downloadVoice`, `downloadFile`, `fetchMissing` in `start` | `src/download.test.ts`, `src/worker.test.ts` |
| Controls | `src/worker.ts`, `src/panel.tsx`, `src/protocol.ts` | `voice-alerts.toggle-mute`, `voice-alerts.test`, `voice-alerts.next-output`, the Voice Alerts panel | `src/worker.test.ts`, `src/panel.test.tsx` |
| Settings | `orca-plugin.json`, `src/worker.ts` | `contributes.settings`, `readSettings` | `src/worker.test.ts` |

The Alert decider, the Detail lookup logic and the Sentence builder hold no Orca code and no audio code. Thus tests can drive them with plain data. (code: alerts.ts)

For each module in detail, see [Modules](../3-technical/01-modules.md).

Next: [Data flow](02-data-flow.md)
