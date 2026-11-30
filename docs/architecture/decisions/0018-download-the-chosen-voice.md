# 0018. Download the chosen voice when the machine lacks it

## Status

Accepted, 2026-11-29. It adds to [0014](0014-choose-the-voice-from-a-list.md) and [0017](0017-take-a-voice-from-outside-pipers-list.md). It changes one result of [0001](0001-local-speech-with-fallback.md): the plugin now uses the network, for voice files only.

## Context

A release brings only the plugin, not the voices. Release 0.5.5 added the voice Mei. Orca then updated the plugin on a second machine, and Mei was not there. The person had to run the download of the runbook on each machine, and asked that the plugin do this itself, also for voices that a later release adds.

Until this decision, the plugin sent nothing over the network. This was a quality goal, and the README said so.

Piper's own repository changes voices under the same name. Its newest revision had another model for `en_US-amy-medium` than the one that this plugin was heard with. (observed: `rhasspy/piper-voices` on Hugging Face, 2026-11-29)

## Decision

- When the chosen voice is a Piper voice, and the machine lacks one of its two files, the worker downloads the absent files.
- The worker downloads only the chosen voice. The seven voices of the list are 719 MB together, and most machines use one.
- The source of each model is fixed in the code: the address at one revision of its repository, and the size and the SHA-256 of both files.
- The revision for Piper's own voices is the last one whose six models are the files that were heard for this plugin.
- A file is kept only when its size and its SHA-256 are the checked ones. The data goes to a part file first.
- A file that is on the machine is never replaced.
- The request holds only the address of the file. The plugin adds no header and no cookie.
- A new setting, **Download a missing voice**, is on by default. Off, the plugin makes no request on the network.
- A machine without Piper downloads nothing.
- An alert never waits for a download. The system voice speaks until the voice is there.
- The status bar shows **Voice downloading**. After a failure it shows **Voice missing**, with the reason in its tooltip.
- A failed download is tried again at a later sentence or setting change, 10 minutes later or more. A file that is not the checked one is not tried again until the worker starts again.
- The download uses the `fetch` of Node.js. It needs no program and no package.

## Consequences

- A voice that a release adds comes to each machine when the person chooses it there. Nobody runs a command.
- The plugin now uses the network. Hugging Face and its file servers see the machine's network address, and the voice. No text, no sound and no data about the person or the agents is sent.
- The quality goal "Data stays on the machine" has new words: no text and no sound leaves the machine.
- A new setting makes each machine approve the update. Thus the person sees a prompt before the plugin first uses the network.
- Each machine gets the same files, whatever the repositories hold later. A newer model of a voice needs a new revision in the code, and a release.
- If a maker removes a repository or a file, the download fails, and the system voice speaks. Machines that have the voice keep it.
- Piper's own downloader takes the newest files. Thus a voice that was installed by hand can differ from the one that the plugin downloads. The plugin does not replace it.
- The checks show that a file is the one that was heard. They do not show that its maker is honest.
- A new voice now needs its source in `VOICE_SOURCES`. See [Change the voice](../guides/change-the-voice.md).
- The runbook keeps its download commands, for a machine where the download is off or cannot reach Hugging Face.

## Evidence

- (code: download.ts VOICE_SOURCES downloadFile downloadVoice createDownloader removeStaleParts; worker.ts start fetchMissing applyStatus activate; orca-plugin.json downloadVoices)
- Tests in `src/download.test.ts`: "each model in the voice list has a source at a fixed revision, with a size and a SHA-256", "a file gets its name only when its size and its SHA-256 are the checked ones", and "a voice gets only the files that it lacks, and a file that is there is never replaced".
- Tests in `src/worker.test.ts`: "a chosen voice that this machine lacks is downloaded, and the status bar shows it until the voice is there", and "nothing is downloaded with the setting off, for the system voice, or for a voice that is there".
- (observed: Hugging Face, 2026-11-29) At revision `e7229f7d33a10e145e109b886d661984201ac3c4` of `rhasspy/piper-voices`, dated 2026-11-02, the six models and their settings files were the same as the files on one machine. That machine got them with Piper's downloader on 2026-11-06 and 2026-11-23. At the next revision, dated 2026-11-09, both files of `en_US-amy-medium` differed.
- (observed: Node.js 25.9.0 on Linux, 2026-11-29) `downloadVoice` downloaded all seven models into an empty folder. Each file was the same, byte for byte, as the file in the voices folder.
- (observed: the same, 2026-11-29) A host name that does not exist gave `fetch failed: getaddrinfo ENOTFOUND`. A file that does not exist gave `the server answered 404`. The newer settings file of Amy was refused as bigger than the checked file. No file was left in the folder.
- (observed: Orca 1.4.282, Node.js 24.22.3 in its plugin host, Linux, 2026-11-29) With `en_US-amy-medium` moved away and chosen, a development copy of the plugin logged `downloading the voice en_US-amy-medium`, and one second later `voice downloaded: en_US-amy-medium`. Both files were the same as the ones moved away, and Piper made a sound file with the model.
- The status bar texts were not seen on screen. The tests check them.
- The download was not run on macOS, and not behind a proxy.
