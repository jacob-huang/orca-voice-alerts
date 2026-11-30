# 0014. Let the person choose the voice from a fixed list

## Status

Accepted, 2026-11-23.

## Context

The plugin used one Piper voice, Ryan, on every machine. The model path was fixed in the code, so a different voice needed a code change and a release. The runbook already installed two more voices, Lessac and Amy, in medium quality. The person asked for the high quality voices.

An Orca setting can show a list only if the manifest names each value. The plugin cannot fill the list from the files on a machine.

## Decision

- The setting **Voice** chooses the voice from a fixed list: six Piper voices, and the system voice.
- Since decision [0017](0017-take-a-voice-from-outside-pipers-list.md), the list has a seventh Piper voice, Mei, which is not from Piper's own list.
- Four voices are high quality: Ryan, Lessac, LJSpeech and Cori, which is British. Two are medium quality: Lessac and Amy. The list shows the quality of each.
- The list has English voices with one speaker only. `en_US-libritts-high` is high quality too, but it has 904 speakers and no one voice.
- Ryan stays the default, so a machine that changes nothing sounds as before.
- The setting holds a short key, such as `ryan`. The code maps the key to the model file. A key that is not in the list counts as the default.
- The system voice is a choice too. The plugin then does not try Piper.
- The worker reads the setting before each sentence, as it reads the rate and the volume.

## Consequences

- The person changes the voice in Settings, on each machine, with no release.
- A voice that is not installed on a machine falls back to the system voice there. The alert still plays. Since decision [0018](0018-download-the-chosen-voice.md), the plugin then downloads the voice.
- A new voice needs a change in the code and in the manifest, and a release. See [Change the voice](../guides/change-the-voice.md).
- The setting value never becomes part of a file path. Only the model names in the code do.
- A new setting makes each machine approve the update.

## Evidence

- (code: speaker.ts PIPER_VOICES modelFor withFallback; worker.ts start; orca-plugin.json voice)
- Tests "each voice in the list has its model file, and an unknown name gets the default voice" and "the Voice setting in the manifest lists exactly the voices the code knows" in `src/speaker.test.ts`.
- (observed: Orca 1.4.272, 2026-11-23) `orca plugin validate` accepts a setting of type `string` with `enum` and `enumLabels`, and refuses a default that is not in the list.
- (observed: Piper on Linux, 2026-11-23) Piper 1.8.0 made a sound file with each of the six models. Only Ryan was heard.
