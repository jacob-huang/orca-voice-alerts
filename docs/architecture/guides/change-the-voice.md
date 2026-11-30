# Guide: change the voice

For feature developers. This guide has two procedures: add a Piper voice to the list, and add a new speech backend.

Read first: [Speech pipeline](../3-technical/04-speech-pipeline.md), and decisions [0001](../decisions/0001-local-speech-with-fallback.md), [0007](../decisions/0007-one-phrase-at-a-time.md) and [0018](../decisions/0018-download-the-chosen-voice.md).

## Add a Piper voice to the list

The person chooses the voice in the **Voice** setting. The list is fixed in the code and in the manifest. See [Speech pipeline](../3-technical/04-speech-pipeline.md#the-voice) and decision [0014](../decisions/0014-choose-the-voice-from-a-list.md).

1. Choose a Piper voice, and download it on your machine. For the download command, see [RUNBOOK.md, 4. Install Piper and the voices](../../../RUNBOOK.md#4-install-piper-and-the-voices).
2. Add a short key and the model name to `PIPER_VOICES` in `src/speaker.ts`.
3. Add the key to `enum`, and its name to `enumLabels`, in the `voice` setting in `orca-plugin.json`. Keep the order of `PIPER_VOICES`, with `system` last.
4. Add the model to `VOICE_SOURCES` in `src/download.ts`, so that the plugin can download it. Give the address of its folder at one fixed revision of the repository, never at a branch such as `main`. Give the size in bytes and the SHA-256 of the model and of its settings file. Take them from the files that you listened to: `stat` and `shasum -a 256`.
5. Add the model to the download command in `RUNBOOK.md` step 4, for machines where the download is off.
6. Add the voice to the table in [Speech pipeline](../3-technical/04-speech-pipeline.md#the-voice), and to the `voice` row in [Settings](../3-technical/05-settings.md).
7. Run `orca plugin test .`. One test checks that the manifest and the code have the same list. One checks that each voice has a source.
8. Move the two files of the voice out of `~/.local/share/piper/voices`. Load the folder, and choose the voice in Settings. The log must show `voice downloaded`. Compare the new files with the ones that you moved.
9. Run **Voice Alerts: Say a test phrase**, and listen.
10. Make a release. (see README.md, Release) Each machine downloads the voice when its person chooses it.

**A voice that is not in Piper's own list** has no download through `piper.download_voices`. Read decision [0017](../decisions/0017-take-a-voice-from-outside-pipers-list.md) first. Then, in step 5, give the runbook a `curl` command with the repository's revision in the address, and the SHA-256 of both files, as Mei has.

**A newer model of a voice that is in the list** needs a new revision, new sizes and new SHA-256 values in `VOICE_SOURCES`. Machines that have the old files keep them, because the plugin never replaces a file.

To change the default voice, change `DEFAULT_VOICE` in `src/speaker.ts` and `default` in the manifest.

**Caution:** a machine without the model of the chosen voice uses the system voice until the download ends, or always if the download is off. Its log then shows `Piper failed, using the system voice`. The alert still plays, but it sounds different. (code: worker.ts activate)

## Add a speech backend

A speech backend is a new program that turns text into sound.

1. Write a function that returns a `SpeechRunner`, in `src/speaker.ts`.
2. In `speak(text, { rate, volume }, done)`, start the program with `execFile`. Never use a shell.
3. Give the program the time limit `SPEAK_TIMEOUT_MS`.
4. If the program uses the sound server on Linux, pass `env: speechEnv()`.
5. Give the text as one argument, or on stdin. Each sentence starts with the time or a word, so it cannot become a flag.
6. Map the rate setting, -100 to 100, to the program's own unit. Add a function such as `wordsPerMinute`, and a test for its range.
7. Map the volume setting, 0 to 100, to the program's own option. Pass no option at 100, as the other voices do.
8. Return `{ cancel }`. `cancel` must stop the sound at once.
9. Fill in `cancelAll` if the program can keep sound in its own queue. Otherwise leave it empty.
10. Call `done(error)` exactly once, with `null` on success.
11. Use the new runner in `runnersFor`, as the primary voice or as the backup voice.
12. Add tests to `src/platform.test.ts`. Use a small shell script that acts like the program, as the Piper tests do.
13. Add tests to `src/speaker.test.ts` if the fallback or the queue changes.
14. Run `orca plugin test .`, then listen to the test phrase.

## Rules to keep

- A failure of the primary voice must use the backup voice.
- A cancel must not use the backup voice. Mute must stay silent.
- Delete each temporary sound file when its sentence ends, also after an error.
- Add the program's install steps to `RUNBOOK.md`.
- Ask the network only for the voice files in `VOICE_SOURCES`. Send no text and no sound.
- Update [Speech pipeline](../3-technical/04-speech-pipeline.md) in the same commit.
