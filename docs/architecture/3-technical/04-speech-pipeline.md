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
| Part file of a download | `~/.local/share/piper/voices/.<file name>.<random id>.part` |
| Sound file | `<temporary folder>/voice-alerts-<random id>.wav` |

(code: speaker.ts PIPER_BIN VOICES_DIR modelFor createPiper; download.ts downloadFile) For the install of these files, see [RUNBOOK.md, 4. Install Piper and the voices](../../../RUNBOOK.md#4-install-piper-and-the-voices).

## The voice

The **Voice** setting chooses the voice. The worker reads it before each sentence, with the rate and the volume. (code: worker.ts start; speaker.ts PIPER_VOICES modelFor)

| Setting value | Shown as | Voice |
|---|---|---|
| `ryan` | Ryan (high) | Piper with `en_US-ryan-high`. This is the default. |
| `lessac-high` | Lessac (high) | Piper with `en_US-lessac-high` |
| `ljspeech` | LJSpeech (high) | Piper with `en_US-ljspeech-high` |
| `cori` | Cori (high, British) | Piper with `en_GB-cori-high` |
| `mei` | Mei (high) | Piper with `en_US-mei-high`, which is not from Piper's own list |
| `lessac` | Lessac (medium) | Piper with `en_US-lessac-medium` |
| `amy` | Amy (medium) | Piper with `en_US-amy-medium` |
| `system` | System voice | The backup voice, with no try of Piper |

- Each voice in the list has one speaker. `en_US-libritts-high` is not in the list, because it has 904 speakers and no one voice. (observed: Piper 1.8.0, 2026-11-23)
- Mei comes from its maker's repository, not from Piper's list. Its sound file is at 32,000 Hz; those of the other voices are at 22,050 Hz. The player takes the rate from the file, so the plugin passes no option for it. See decision [0017](../decisions/0017-take-a-voice-from-outside-pipers-list.md). (observed: Piper 1.8.0 and `pw-play` on Linux, 2026-11-29)
- A value that is not in the list counts as `ryan`. Thus a bad setting cannot silence alerts, and cannot point to a file outside the voices folder.
- If the model of the chosen voice is not on the machine, the worker downloads it. See [The download of a missing voice](#the-download-of-a-missing-voice). Until the voice is there, Piper fails, and the backup voice speaks. See [Fallback rules](#fallback-rules). The log says `voice missing` for each sentence. (code: speaker.ts missingModel; worker.ts start fetchMissing showStatus)
- A voice needs two files: the model, `<model>.onnx`, and its settings file, `<model>.onnx.json`. A download that stopped halfway can leave one without the other. Piper fails without either, so the plugin calls the voice missing if either is absent. (observed: Piper 1.8.0, 2026-11-23)
- The plugin checks for the files at start, on unmute, before each sentence, when a setting changes, and when its own download ends. It does not watch the folder. Thus after a download by hand the warning clears at the next alert.
- The list in `orca-plugin.json` must be the same as the list in the code. A test checks this. (code: speaker.test.ts)

## The download of a missing voice

A release brings only the plugin, not the voices. Thus the worker downloads the chosen voice when the machine lacks it. See decision [0018](../decisions/0018-download-the-chosen-voice.md). (code: worker.ts start fetchMissing; download.ts)

```mermaid
flowchart TD
  check["At start, at a setting change, before each sentence"] --> piper{"Is a Piper voice chosen, and is one of its two files absent?"}
  piper -->|No| none(["No download"])
  piper -->|Yes| allowed{"Is Download a missing voice on?"}
  allowed -->|No| missing(["Status bar: Voice missing"])
  allowed -->|Yes| busy{"Does a download run, or did one fail less than 10 minutes ago?"}
  busy -->|Yes| wait(["No new download now"])
  busy -->|No| get["Status bar: Voice downloading<br/>Download each absent file to a part file"]
  get --> same{"Are the size and the SHA-256 the checked ones?"}
  same -->|Yes| keep(["Give the file its name<br/>Status bar: Voice on"])
  same -->|No| drop(["Delete the part file<br/>Status bar: Voice missing, with the reason"])
```

- **Only the chosen voice is downloaded.** The seven voices of the list are 719 MB together. One voice is 63 to 129 MB.
- **The sources are fixed in the code.** `VOICE_SOURCES` has, for each model, the address of its folder at one revision, and the size and the SHA-256 of both files. A test checks that it has exactly the models of `PIPER_VOICES`. (code: download.ts VOICE_SOURCES; download.test.ts)

  | Models | Repository on Hugging Face | Revision |
  |---|---|---|
  | The six voices from Piper's own list | `rhasspy/piper-voices` | `e7229f7d33a10e145e109b886d661984201ac3c4` |
  | `en_US-mei-high` | `VINUK/piper-gpl-revamped-voices` | `1dfd49923c527223c0eec74e37f23a93833bddf0` |

- **The revision is fixed because the files change.** Piper's repository retrains voices under the same name. Its revision of 2026-11-28 has another model for `en_US-amy-medium`. The fixed revision is the last one whose six models are the files that were heard for this plugin. (observed: Hugging Face, 2026-11-29)
- **The settings file comes first.** It is small. Thus a wrong source fails before the big download starts.
- **A file gets its name only after the checks.** The data goes to a part file with a random name, in the voices folder. A file with the name of a voice is thus always whole. A part file is removed when its download ends, also after an error.
- **A file that is there is never replaced.** The worker downloads only the files that are absent. A voice that the person installed stays as it is.
- **A download stops** when it gets more bytes than the checked size, when no data comes for 60 seconds, and when the worker stops.
- **An alert never waits.** The backup voice speaks while the download runs. One download runs at a time. If the person chooses another missing voice meanwhile, its download starts when the first one ends.
- **Mute does not stop a download.** The voice is then there when the person unmutes. The status bar still shows **Voice muted**.
- **A failed download is tried again** at a later sentence or setting change, 10 minutes later or more. No timer starts a download. After a file that is not the checked one, the worker does not try again until it starts again. (code: worker.ts DOWNLOAD_RETRY_MS; download.ts DownloadError)
- **A machine without Piper is asked again each time,** with no wait. Thus the voice is downloaded at the first sentence or setting change after Piper is installed. (code: worker.ts fetchMissing; download.ts downloadBlocker)
- **The request holds the address only.** The plugin adds no header and no cookie. Hugging Face redirects the model file to its file servers, and `fetch` follows. The checks apply to what arrives, from any server.
- **A killed worker can leave a part file.** `activate` calls `removeStaleParts` at each start. It removes part files of this user that are more than 10 minutes old. A download that runs writes more often than that. (code: download.ts removeStaleParts STALE_PART_MS)
- **Seen on one Linux machine:** the worker downloaded `en_US-amy-medium` in about one second, and the files were the same as those from Piper's downloader. All seven models came down with the checked sizes and SHA-256 values. (observed: Orca 1.4.282, Node.js 24.22.3, 2026-11-29) Not run on macOS.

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

The person chooses where the alerts play in the Voice Alerts panel, in Orca's right sidebar. With nothing chosen, which is the default, the system's sound output plays. (code: panel.tsx; outputs.ts; worker.ts start outputState targetOf; speaker.ts createPiper)

### The panel

```mermaid
sequenceDiagram
  participant P as panel.tsx
  participant W as worker.ts
  participant D as pw-dump
  participant S as the plugin's store

  Note over P: At start, on Refresh, and every 3 seconds while shown
  P->>W: request output.get
  W->>S: get "output"
  W->>D: list the outputs
  W-->>P: the outputs, the choice, and a note
  Note over P: The person chooses an entry of the list
  P->>W: request output.choose, with PipeWire's name or null
  W->>S: set "output", or delete it
  W-->>P: post output.changed
  W->>W: say "Voice alerts play here" on the new output
```

- **The list has System default and each output of the machine.** The outputs are those that the machine has at that moment.
- **Orca gives a panel no event for a list that opens.** Thus the panel reads the outputs again every 3 seconds while it is shown, and at once on Refresh. A hidden panel does not ask. An answer that is the same as the last one draws nothing again. (code: panel.tsx setup show)
- **Only an output that the machine has now can be chosen.** The worker takes the name from its own list, not from the request. (code: worker.ts start output.choose)
- **A chosen output that is away stays in the list,** as "not connected", with a note that says where the alerts play meanwhile.
- **The choice is not a setting.** Settings can show a list only if the manifest names each value, and the outputs differ on each machine. The choice is in the plugin's own store, under the key `output`, with PipeWire's name and the readable name of the output. See decision [0016](../decisions/0016-choose-the-sound-output-in-a-panel.md).

The command **Voice Alerts: Use the next sound output** changes the same choice with no panel. Each run takes the next output of the machine, and after the last one the system's output again. (code: worker.ts start; outputs.ts nextOutput)

### Before each sentence

```mermaid
flowchart TD
  start["Before each sentence"] --> set{"Is an output chosen?"}
  set -->|No| system(["No target: the system's output plays"])
  set -->|Yes| can{"Linux, with a Piper voice?"}
  can -->|No| system
  can -->|Yes| list["Run pw-dump, and take the outputs"]
  list --> found{"Is the chosen output among them?"}
  found -->|Yes| target(["pw-play --target with PipeWire's name of the output"])
  found -->|No, or pw-dump failed| system
```

- **Only real outputs count.** An output is a PipeWire node of the class `Audio/Sink`. The `auto_null` output, which PipeWire makes when the machine has no output, is left out, because sound that goes there is heard nowhere. (code: outputs.ts parseOutputs)
- **The chosen output is found by PipeWire's name,** such as `alsa_output.usb-…`. That name stays the same between restarts. The numbers that `wpctl status` shows do not. If no output has the name, the readable name is tried, because PipeWire can give a device another name when its mode changes. (code: outputs.ts findOutput) (observed: PipeWire 1.6.2, 2026-11-23)
- **The outputs are listed before each sentence,** and only when an output is chosen. `pw-dump` took 15 ms on one machine. Thus a headset that was turned on plays the next alert, with no restart. (observed: PipeWire 1.6.2, 2026-11-23)
- **An output that is away never costs the alert.** The sentence then plays on the system's output. This is also what PipeWire does with a target that it does not know. (observed: PipeWire 1.6.2, `pw-play --target no_such_device`, 2026-11-23)
- **The log says where the alerts play,** in one line that starts with `sound output:`. The same line is not repeated for each sentence.
- **Only `pw-play` has the option.** `afplay` on macOS always uses the system's output. The backup voices, `spd-say` and `say`, get no target either. Thus the choice has no effect on macOS, with the system voice, and when Piper fails and the backup voice speaks. The panel says so, and on macOS its list is turned off.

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
