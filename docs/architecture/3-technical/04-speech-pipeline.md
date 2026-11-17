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

  Q->>F: speak(text, rate)
  F->>P: start with --model, --length-scale, --output_file
  F->>P: text on stdin
  P-->>F: WAV file written
  F->>A: start with the WAV file
  A-->>F: playback done
  F->>F: remove the WAV file
  F-->>Q: done
  Note over F,B: If piper or the player fails
  F->>B: speak(text, rate)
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
| Voice model | `~/.local/share/piper/voices/en_US-ryan-high.onnx` |
| Sound file | `<temporary folder>/voice-alerts-<random id>.wav` |

(code: speaker.ts PIPER_BIN PIPER_MODEL createPiper) For the install of these files, see [RUNBOOK.md, 4. Install Piper and the voices](../../../RUNBOOK.md#4-install-piper-and-the-voices).

## The queue

`createSpeaker` speaks one sentence at a time, in the order received. (code: speaker.ts createSpeaker)

- **Size:** at most 4 sentences wait. A new sentence then drops the oldest waiting one. The sentence that plays now continues.
- **Rate:** the queue reads the rate setting just before each sentence.
- **Errors:** a failed sentence goes to `onError`, and the next sentence starts.
- **Stop:** `stop()` clears the queue, cancels the sentence that plays, and calls `cancelAll` on the runner. A counter makes sure that late callbacks from the stopped sentence do nothing.

## The rate

The rate setting goes from -100 (slowest) to 100 (fastest). Each voice gets it in its own unit. (code: speaker.ts lengthScale wordsPerMinute spdSay)

| Voice | Unit | Formula | At -100 | At 0 | At 100 |
|---|---|---|---|---|---|
| Piper | length scale, bigger is slower | `1 - rate / 200`, two decimals | 1.5 | 1 | 0.5 |
| macOS `say` | words per minute | `175 × (1 + rate / 200)`, rounded | 88 | 175 | 263 |
| `spd-say` | its own rate | the setting as it is | -100 | 0 | 100 |

## Fallback rules

`withFallback` tries the primary voice. If that fails, it tries the backup voice with the same text and rate. (code: speaker.ts withFallback)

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
