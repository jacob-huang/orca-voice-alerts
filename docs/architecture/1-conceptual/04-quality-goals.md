# Quality goals

Level 1, conceptual. This page lists the qualities that the design protects. Keep them when you change the plugin.

The code and the history do not rank all the goals. Thus this page gives no overall order. It gives an order only where the evidence shows one.

## The goals

| Goal | What it means | Evidence |
|---|---|---|
| Data stays on the machine | Speech is made on the machine. The plugin sends no text and no sound over the network. It uses the network only to install Piper and to download voice files. | (code: speaker.ts runnersFor; download.ts downloadFile) (see README.md, Voice Alerts) |
| No silent failure | If speech fails, the person must find out. | (code: worker.ts start onError; speaker.ts withFallback) |
| No old or wrong news | The plugin does not read out a message from an earlier turn. | (code: describe.ts isFresh; speaker.ts createSpeaker) |
| No flood of alerts | Short states, repeated states and restored states make no sound. | (code: alerts.ts createAlerts) |
| Safe handling of agent text | Text from agents cannot become a command, and text that looks like a secret is not spoken. | (code: message.ts looksSecret; speaker.ts spdSay) |
| Fewer details, never no alert | If Orca's status store changes, alerts still play with fewer parts. | (code: details.ts readDetails) |

## Where the evidence gives an order

Each line says which goal wins when two goals disagree.

- **No old news is preferred to complete news.** When alerts pile up, the queue drops the oldest waiting sentence. The code says: "Stale news is worse than missed news". (code: speaker.ts createSpeaker)
- **A correct sentence is preferred to a complete sentence.** If the details are not fresh, the plugin drops What. It does not read an earlier turn's message. (code: describe.ts isFresh)
- **An alert is preferred to its details.** A fault in the status store must cost only the extra detail, never the alert. (code: details.ts)
- **Any voice is preferred to silence.** If Piper fails, the system voice speaks the same sentence. (code: speaker.ts withFallback)
- **One notice is preferred to a flood of notices.** A failure shows "Voice failed" once, then goes only to the log. (code: worker.ts start)

## Two kinds of privacy

These two ideas are different. Do not mix them.

1. **Nothing leaves the machine.** This is a design rule. The plugin makes speech locally, and it calls no speech service on the network. It uses the network only to install Piper and to download voices, and sends nothing about the person or the agents. See decision [0018](../decisions/0018-download-the-chosen-voice.md).
2. **People near the speakers hear the alert.** This is a known exposure, and not a fault. The What part reads part of an agent's message aloud. The plugin also writes each spoken sentence to the plugin log.

The **Say what happened** setting (`speakWhat`) is on by default. Thus the second exposure is present unless the person turns it off. (code: orca-plugin.json speakWhat) (see README.md, Voice Alerts)

The plugin reduces this exposure, but it does not remove it. See [Privacy and safety](../2-logical/05-privacy-and-safety.md).

## Trade-offs to know

- **Alerts come at least 1.5 seconds late.** This delay prevents alerts for states that last only a moment. When the details are not fresh, the reads add up to 2.1 seconds. The delay is then up to about 3.6 seconds. (code: alerts.ts createAlerts; describe.ts createDescriber)
- **What is often missing on Orca 1.4.261.** Orca saves the status store only every few minutes. Thus the details are often not fresh. The rule against old news wins. (observed: Orca 1.4.261, 2026-11-16; see RUNBOOK.md, After upgrading Orca)
- **A muted plugin loses alerts.** Mute does not keep alerts to speak later.

Next: [Level 2, building blocks](../2-logical/01-building-blocks.md)
