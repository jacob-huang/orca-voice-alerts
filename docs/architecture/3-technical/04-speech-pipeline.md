# Speech pipeline

Level 3, technical. This page tells how a sentence becomes sound, from the queue to the processes.

## Processes for one sentence

```mermaid
sequenceDiagram
  participant Q as createSpeaker queue
  participant F as withFallback
  participant P as piper
  participant A as player
  participant B as backup voice

  Q->>F: speak(text, rate, volume and sound output)
  F->>P: start with --model, --length-scale, --output_file
  F->>P: text on stdin
  P-->>F: WAV file written
  F->>A: start with the volume option, the target option and the WAV file
  A-->>F: playback done
  F->>F: remove the WAV file
  F-->>Q: done
  Note over F,B: If piper or the player fails
  F->>B: speak(text, rate and volume)
  B-->>F: done, or an error
  F-->>Q: done, or an error
```

| Platform | Primary voice | Player | Backup voice |
|---|---|---|---|
| Linux | Piper | `pw-play` | `spd-say --wait` |
| macOS | Piper | `/usr/bin/afplay` | `/usr/bin/say` |

(code: speaker.ts runnersFor)

## Files

| File | Path |
|---|---|
| Piper program | `~/.local/share/piper/venv/bin/piper` |
| Voice models | `~/.local/share/piper/voices/<model>.onnx` |
| Sound file | `<temporary folder>/voice-alerts-<random id>.wav` |

(code: speaker.ts PIPER_BIN modelFor createPiper) For the install of these files, see [RUNBOOK.md, 4. Install Piper and the voices](../../../RUNBOOK.md#4-install-piper-and-the-voices).

## The voice

The **Voice** setting chooses the voice. The worker reads it before each sentence, with the rate and the volume. (code: worker.ts start; speaker.ts PIPER_VOICES modelFor)

| Setting value | Shown as | Voice |
|---|---|---|
| `ryan` | Ryan (high) | Piper with `en_US-ryan-high`. This is the default. |
| `lessac-high` | Lessac (high) | Piper with `en_US-lessac-high` |
| `ljspeech` | LJSpeech (high) | Piper with `en_US-ljspeech-high` |
| `cori` | Cori (high, British) | Piper with `en_GB-cori-high` |
| `lessac` | Lessac (medium) | Piper with `en_US-lessac-medium` |
| `amy` | Amy (medium) | Piper with `en_US-amy-medium` |
| `system` | System voice | The backup voice, with no try of Piper |

- Each voice in the list has one speaker. `en_US-libritts-high` is not in the list, because it has 904 speakers and no one voice. (observed: Piper 1.8.0, 2026-11-23)
- A value that is not in the list counts as `ryan`. Thus a bad setting cannot silence alerts, and cannot point to a file outside the voices folder.
- If the model of the chosen voice is not on the machine, Piper fails, and the backup voice speaks. See [Fallback rules](#fallback-rules). The status bar then shows **Voice missing**, with the missing file in its tooltip, and the log says `voice missing` for each sentence. (code: speaker.ts missingModel; worker.ts start showStatus)
- A voice needs two files: the model, `<model>.onnx`, and its settings file, `<model>.onnx.json`. A download that stopped halfway can leave one without the other. Piper fails without either, so the plugin calls the voice missing if either is absent. (observed: Piper 1.8.0, 2026-11-23)
- The plugin checks for the files at start, on unmute, before each sentence, and when a setting changes. It does not watch the folder. Thus after a download the warning clears at the next alert.
- The list in `orca-plugin.json` must be the same as the list in the code. A test checks this. (code: speaker.test.ts)

## The queue

`createSpeaker` speaks one sentence at a time, in the order received. (code: speaker.ts createSpeaker)

- **Size:** at most 4 sentences wait. A new sentence then drops the oldest waiting one. The sentence that plays now continues.
- **Rate and volume:** the queue reads both settings just before each sentence. (code: worker.ts start voice)
- **Errors:** a failed sentence goes to `onError`, and the next sentence starts.
- **Stop:** `stop()` clears the queue, cancels the sentence that plays, and calls `cancelAll` on the runner. A counter makes sure that late callbacks from the stopped sentence do nothing.

## The rate

The rate setting goes from -100 (slowest) to 100 (fastest). Each voice gets it in its own unit. (code: speaker.ts lengthScale wordsPerMinute spdSay)

| Voice | Unit | Formula | At -100 | At 0 | At 100 |
|---|---|---|---|---|---|
| Piper | length scale, bigger is slower | `1 - rate / 200`, two decimals | 1.5 | 1 | 0.5 |
| macOS `say` | words per minute | `175 × (1 + rate / 200)`, rounded | 88 | 175 | 263 |
| `spd-say` | its own rate | the setting as it is | -100 | 0 | 100 |

## The volume

The volume setting goes from 0 (silent) to 100 (normal). It changes only the alerts, not the system volume. Each voice gets it in its own form. (code: speaker.ts playerVolume spdVolume createPiper createMacSay createSpdSay)

| Voice | Option | Formula | At 0 | At 40 | At 100 |
|---|---|---|---|---|---|
| `afplay` (macOS) | `-v` | `volume / 100` | 0 | 0.4 | no option |
| `pw-play` (Linux) | `--volume` | `volume / 100` | 0 | 0.4 | no option |
| macOS `say` | `[[volm]]` at the start of the text | `volume / 100` | 0 | 0.4 | no command |
| `spd-say` | `-i` | `volume - 100` | -100 | -60 | no option |

- **At 100, no option is passed.** Thus speech at the default sounds as it did before the setting existed.
- **Values outside 0 to 100 are held at the nearest end.** A value that is not a number counts as 100, so a bad setting cannot silence alerts.
- **The system volume still applies.** If the system volume is 0, alerts are silent at any setting.
- **`pw-play --volume` was heard on a real Linux machine.** At 25, Piper's alerts were quieter. `spd-say -i` was not heard; the tests check its arguments only. (code: platform.test.ts)

## The sound output

The **Sound output** setting chooses where the alerts play. Empty, which is the default, the system's sound output plays. (code: outputs.ts; worker.ts start targetOf; speaker.ts createPiper)

```mermaid
flowchart TD
  start["Before each sentence"] --> set{"Is the setting empty?"}
  set -->|Yes| system(["No target: the system's output plays"])
  set -->|No| can{"Linux, with a Piper voice?"}
  can -->|No| system
  can -->|Yes| list["Run pw-dump, and take the outputs"]
  list --> found{"Does an output match the setting?"}
  found -->|Yes| target(["pw-play --target with PipeWire's name of the output"])
  found -->|No, or pw-dump failed| system
```

- **The setting holds a name.** It is the name that the system's sound settings show, such as `Dell SL525 Speakerphone - USB Analog Stereo`, or a part of it, such as `dell`. PipeWire's own name of the output, such as `alsa_output.usb-…`, is accepted too. Letter case does not count.
- **A whole name wins over a part.** If no output has the whole name, the first output that holds the text is taken. (code: outputs.ts findOutput)
- **Only real outputs count.** An output is a PipeWire node of the class `Audio/Sink`. The `auto_null` output, which PipeWire makes when the machine has no output, is left out, because sound that goes there is heard nowhere. (code: outputs.ts parseOutputs)
- **The player gets PipeWire's name,** not the name that the person typed. That name stays the same between restarts. The numbers that `wpctl status` shows do not. (observed: PipeWire 1.6.2, 2026-11-23)
- **The outputs are listed before each sentence,** and only when the setting is not empty. `pw-dump` took 15 ms on one machine. Thus a headset that was turned on plays the next alert, with no restart. (observed: PipeWire 1.6.2, 2026-11-23)
- **An output that is away never costs the alert.** The sentence then plays on the system's output. This is also what PipeWire does with a target that it does not know. (observed: PipeWire 1.6.2, `pw-play --target no_such_device`, 2026-11-23)
- **The log says where the alerts play,** in one line that starts with `sound output:`. The same line is not repeated for each sentence.
- **Only `pw-play` has the option.** `afplay` on macOS always uses the system's output. The backup voices, `spd-say` and `say`, get no target either. Thus the setting has no effect on macOS, with the system voice, and when Piper fails and the backup voice speaks.

The command **Voice Alerts: Use the next sound output** sets the setting with no typing. Each run takes the next output of the machine, and after the last one the system's output again. It then says "Voice alerts play here" on the new output. It keeps the readable name in the setting, or PipeWire's name when two outputs have the same readable name. (code: worker.ts start; outputs.ts nextOutput settingFor)

## Fallback rules

`withFallback` tries the primary voice. If that fails, it tries the backup voice with the same text, rate and volume. The backup voice always plays on the system's sound output. If the person chose the system voice, it starts the backup voice at once. (code: speaker.ts withFallback)

- If the primary voice was cancelled, it does not try the backup voice. Thus mute does not start the backup voice.
- The worker logs the first fallback only. (code: worker.ts activate)

## Stop and time limits

| Item | Value | Code |
|---|---|---|
| Time limit for each process | 5 minutes | `speaker.ts SPEAK_TIMEOUT_MS` |
| Stop Piper | kills the running process, Piper or the player | `speaker.ts createPiper` |
| Stop `say` | kills the process, which stops its sound | `speaker.ts createMacSay` |
| Stop `spd-say` | kills the client, then runs `spd-say --cancel` to stop sound in the queue | `speaker.ts spdSay` |

The time limit only protects against a process that does not end. It does not cut a long sentence short.

## Cleanup of sound files

The worker can stop during a sentence, before it removes the sound file. Thus `activate` calls `removeStaleWavs` at each start. (code: worker.ts activate)

It removes a file only if all these are true:

- The name matches `voice-alerts-<uuid>.wav`.
- It is a normal file that belongs to the same user.
- It is more than 11 minutes old. No sentence plays for that long. (code: speaker.ts STALE_WAV_MS)

Next: [Settings](05-settings.md)
