# 0015. Let the person choose the sound output by its name

## Status

Replaced by [0016](0016-choose-the-sound-output-in-a-panel.md), 2026-11-23. Release 0.5.0 had this design. The parts about `pw-play`, the system's output as the fallback, and the limits on macOS and with the system voice still apply.

## Context

The alerts played on the system's sound output only. A person who works with a headset, or who wants the alerts on other speakers than the rest of the sound, had to change the output of the whole system. The person asked for a setting that chooses the sound output, with the system's output as the default.

Each machine has its own outputs, and they come and go: a headset is turned off, a screen sleeps. An Orca setting can show a list only if the manifest names each value (see decision [0014](0014-choose-the-voice-from-a-list.md)). Thus the plugin cannot show the outputs of a machine as a list in Settings.

On Linux, `pw-play` can play on a named output. On macOS, `afplay` has no such option. The backup voices get their sound from the system's speech service, which the plugin does not direct.

## Decision

- The setting **Sound output** is a text. Empty, which is the default, the system's sound output plays, as before.
- Otherwise the text is the name of an output, or a part of it. The plugin looks for it in the outputs that PipeWire lists: first as a whole name, then as a part, without regard to letter case.
- The player gets PipeWire's own name of the found output. That name stays the same between restarts.
- The plugin lists the outputs before each sentence, and only when the setting is not empty.
- If no output matches, or the list fails, the sentence plays on the system's output. The log says why, once.
- The command **Voice Alerts: Use the next sound output** steps through the outputs of the machine and writes the setting. Thus the person can choose with no typing, and hears the choice on the new output.
- The setting works on Linux with a Piper voice. On macOS, and with the system voice, the system's output plays, and the log says so.

## Consequences

- The person chooses the output on each machine, with no release, and can leave it empty.
- A part of a name, such as `headset`, keeps working when the full name changes a little.
- An output that is away never makes an alert silent. The person can then hear an alert on speakers that they did not choose.
- The person cannot see the list of outputs in Settings. They step through it with the command, or read the names in the system's sound settings.
- Each sentence with a chosen output costs one run of `pw-dump`.
- macOS has no choice of output until a player with such an option is used there.
- A new setting and a new command make each machine approve the update.

## Evidence

- (code: outputs.ts; worker.ts start targetOf next-output; speaker.ts createPiper runnersFor; orca-plugin.json outputDevice)
- Tests in `src/outputs.test.ts`; "the player gets the chosen sound output as its target, only where it has that option" in `src/platform.test.ts`; the sound output tests in `src/worker.test.ts`.
- (observed: PipeWire 1.6.2 on Linux, 2026-11-23) With two outputs on the machine, Piper's sentence was linked to the HDMI output when the setting was `hdmi`, to the USB speakerphone when it was `dell`, and to the system's output when it was empty. `pw-link -l` showed the links while the sentence played. Nobody listened.
- (observed: PipeWire 1.6.2, 2026-11-23) `pw-play --target no_such_device` played on the system's output and ended with no error.
- (observed: PipeWire 1.6.2, 2026-11-23) For some minutes the machine had no real output, and PipeWire listed only `auto_null`, shown as Dummy Output.
