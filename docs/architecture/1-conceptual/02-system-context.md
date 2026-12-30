# System context

Level 1, conceptual. This page shows the plugin as one box, and the people and systems around it.

## Context diagram

```mermaid
flowchart LR
  person(["Person"])
  agents["Coding agents<br/>Claude, Codex, Pi"]
  orca["Orca"]
  plugin["Voice Alerts plugin"]
  piper["Piper<br/>primary voice"]
  system["System voice<br/>backup voice"]
  audio["Speakers"]
  github["GitHub repository<br/>catalog and releases"]
  hf["Hugging Face<br/>voice files"]

  agents -->|"1. status changes"| orca
  orca -->|"2. status events, workspace names"| plugin
  orca -->|"3. status store"| plugin
  plugin -->|"4. sentence text"| piper
  plugin -->|"5. sentence text, if Piper fails"| system
  piper -->|"6. sound"| audio
  system -->|"6. sound"| audio
  audio -->|"7. alert"| person
  person -->|"8. reply"| agents
  person -->|"9. mute, settings"| orca
  github -->|"10. new releases"| orca
  hf -->|"11. the chosen voice, if the machine lacks it"| plugin

  classDef ext fill:#eeeeee,stroke:#666666,color:#000000
  classDef this fill:#cfe3ff,stroke:#1f5fbf,color:#000000
  class agents,orca,piper,system,audio,github,hf ext
  class plugin this
```

The blue box is the plugin. The grey boxes are outside the plugin. The rounded box is a person.

## What moves along each arrow

1. **Status changes.** Each agent tells Orca when it works, waits, or stops.
2. **Status events and workspace names.** Orca sends the plugin an event for each change. The plugin also asks Orca for workspace names.
3. **Status store.** The plugin reads more [details](../glossary.md#details) about the agent from Orca's [status store](../glossary.md#status-store). Orca does not document this store, so these details are optional.
4. **Sentence text to Piper.** Piper makes speech from the text. Piper runs on the same machine.
5. **Sentence text to the system voice.** The plugin uses the system voice only when Piper fails.
6. **Sound.** The voice plays through the normal sound output of the machine.
7. **Alert.** The person hears the sentence.
8. **Reply.** The person goes to the agent and replies. The plugin has no part in the reply.
9. **Mute and settings.** The person mutes the plugin from the status bar, or changes settings in Orca.
10. **New releases.** Orca gets new versions of the plugin from the GitHub repository, and installs them.
11. **The chosen voice.** When the machine lacks the files of the chosen Piper voice, the plugin downloads them from Hugging Face. See [Speech pipeline](../3-technical/04-speech-pipeline.md#the-download-of-a-missing-voice).

## Boundaries

- **Everything except arrows 10 and 11 stays on the machine.** The plugin sends no text and no sound over the network. (code: speaker.ts runnersFor)
- **Arrow 11 brings files only.** The request holds the address of a voice file, and nothing about the person or the agents. The person can turn it off with the **Download missing voices** setting. The plugin also installs Piper from the Python package index, when the machine lacks it. See decisions [0019](../decisions/0019-install-piper-and-the-voices.md) and [0018](../decisions/0018-download-the-chosen-voice.md). (code: download.ts downloadFile; worker.ts start fetchMissing)
- **Orca owns the plugin's life.** Orca starts the plugin, stops it, and gives it settings. The approved capabilities control what Orca gives the plugin. See [Orca integration](../3-technical/02-orca-integration.md).
- **The plugin also has the person's own access.** It is a [trusted worker](../glossary.md#trusted-worker), so it can read files and start programs. It reads Orca's status store and starts the voices this way. See [Privacy and safety](../2-logical/05-privacy-and-safety.md).
- **The status store is outside the plugin's control.** It can change in any Orca release. See [Status store](../3-technical/03-status-store.md).

Next: [Alert life cycle](03-alert-life-cycle.md)
