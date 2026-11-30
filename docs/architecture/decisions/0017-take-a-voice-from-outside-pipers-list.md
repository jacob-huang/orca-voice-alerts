# 0017. Take a voice from outside Piper's own list

## Status

Accepted, 2026-11-29. It adds to [0014](0014-choose-the-voice-from-a-list.md).

## Context

The person asked for more high quality voices. Piper's own list has five high quality English models. The plugin already had the four with one speaker. The fifth, `en_US-libritts-high`, has 904 speakers. (observed: `voices.json` of `rhasspy/piper-voices`, 2026-11-29)

Other people publish models in Piper's format. Piper runs any model file that has its settings file beside it, so such a voice needs no new speech backend. But nobody reviews these models as a group. Each has its own maker, its own licence, and a repository that its maker can change.

The person heard five candidates on one machine, and chose Mei.

## Decision

- The list of the **Voice** setting gets a seventh Piper voice: Mei, with the key `mei` and the model `en_US-mei-high`.
- Mei comes from the repository `VINUK/piper-gpl-revamped-voices` on Hugging Face. The plugin does not hold the model, and a release does not ship it.
- The runbook downloads the model at one fixed revision of that repository, and checks the SHA-256 of the model and of its settings file. If a check fails, the install stops. Since decision [0018](0018-download-the-chosen-voice.md), the plugin does the same download and the same checks itself.
- The rules of decision 0014 stay: a fixed list, a short key that never becomes part of a file path, Ryan as the default, and the system voice when the model is not on the machine.
- A voice from outside Piper's list must have one speaker, as the plugin passes no speaker number.

## Consequences

- The person can choose a voice that Piper's list does not have.
- `piper.download_voices` cannot fetch Mei. The runbook has a second download command for it.
- A change in the maker's repository does not reach a machine, because the revision is fixed. If the maker removes the repository, new machines cannot download Mei. Machines that have it keep it.
- The model's licence in its repository is GPL-3.0. The plugin stays MIT, because it only names the model and does not hold it.
- The model was trained on speech that another speech model made. Its maker says that it can make odd sounds, and can say some words wrong.
- Mei's sound file is at 32,000 Hz. The other voices are at 22,050 Hz. The players take the rate from the file.
- A change to a setting makes each machine approve the update. See [Release and update](../3-technical/06-release-and-update.md).

## Evidence

- (code: speaker.ts PIPER_VOICES; orca-plugin.json voice)
- Tests "each voice in the list has its model file, and an unknown name gets the default voice" and "the Voice setting in the manifest lists exactly the voices the code knows" in `src/speaker.test.ts`.
- (see RUNBOOK.md, 4. Install Piper and the voices) The download command, the revision `1dfd49923c527223c0eec74e37f23a93833bddf0`, and the two SHA-256 values.
- (observed: Hugging Face, 2026-11-29) The repository's licence tag was `gpl-3.0`. The SHA-256 that Hugging Face gives for the model file was the same as that of the downloaded file.
- (observed: Piper 1.8.0 on Linux, 2026-11-29) Piper made a sound file with the model, at 32,000 Hz, and `pw-play` played it. The person heard it and chose it. The sound file has sound above 11,025 Hz, which a file at 22,050 Hz cannot have.
- Mei was not heard on macOS when this record was written.
