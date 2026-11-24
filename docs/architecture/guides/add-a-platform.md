# Guide: add a platform

For feature developers. This guide tells what a new operating system needs. Today the plugin supports Linux and macOS.

Read first: [Orca integration](../3-technical/02-orca-integration.md), [Speech pipeline](../3-technical/04-speech-pipeline.md), [Status store](../3-technical/03-status-store.md), and decision [0001](../decisions/0001-local-speech-with-fallback.md).

## What each platform needs

| Need | Where in the code | Linux today | macOS today |
|---|---|---|---|
| A sound player for Piper's WAV files | `speaker.ts runnersFor` | `pw-play` | `/usr/bin/afplay` |
| A backup voice | `speaker.ts runnersFor` | `spd-say` | `/usr/bin/say` |
| A choice of sound output: an option of the player, and a list of the outputs | `speaker.ts runnersFor` `targetFlag`; `outputs.ts listOutputs`; `worker.ts start` | `--target`, and `pw-dump` | none: `afplay` has no such option |
| The folder of Orca's status store | `details.ts agentHooksDir` | `~/.config/orca/agent-hooks` | `~/Library/Application Support/orca/agent-hooks` |
| Environment for the sound server | `speaker.ts speechEnv` | `XDG_RUNTIME_DIR` | nothing |
| Piper and its voices | `speaker.ts PIPER_HOME` | `~/.local/share/piper` | `~/.local/share/piper` |
| The Piper program in its Python environment | `speaker.ts PIPER_BIN` | `venv/bin/piper` | `venv/bin/piper` |

## Procedure

1. Find the value of `process.platform` for the new system, for example `win32`.
2. Find a sound player that plays a WAV file and ends when it is done.
3. Find a backup voice that speaks text and ends when it is done.
4. Find where Orca keeps `agent-hooks` on the new system. Do not guess. Look on a real machine.
5. Add the player and the backup voice to `runnersFor` in `src/speaker.ts`. Use absolute paths, because Orca starts workers with a reduced environment.
6. If the player can play on a chosen sound output, give its option as `targetFlag` in `runnersFor`, write a function that lists the outputs as `listOutputs` does, and use it for the platform in `start` in `src/worker.ts`. Otherwise the list of sound outputs in the panel is turned off there: say so in `README.md`.
7. If the backup voice is a new program, write its runner. See [Change the voice](change-the-voice.md#add-a-speech-backend).
8. Add the folder to `agentHooksDir` in `src/details.ts`.
9. Check `speechEnv` in `src/speaker.ts`. Add any variable that the sound server needs.
10. Check `PIPER_BIN` in `src/speaker.ts`. Python environments on Windows put programs in `Scripts`, not in `bin`.
11. Check `removeStaleWavs`. It skips the owner check when the system has no user ids.
12. Add the platform to the test "each platform gets its own player and backup voice" in `src/platform.test.ts`.
13. Add the platform to the test "the status paths follow the platform" in `src/details.test.ts`.
14. Run `orca plugin test .`.
15. Add the install steps for the platform to `RUNBOOK.md`: the checks in step 1, and the packages in step 2.
16. Change the list of platforms in `README.md`.
17. Install the plugin on a real machine of the new platform, and listen to an alert.

## Rules to keep

- Do not change the behavior on Linux or macOS.
- Mark the new platform as untested in `README.md` and `RUNBOOK.md` until a person hears it on a real machine.
- Update the [platform tables](../3-technical/04-speech-pipeline.md#processes-for-one-sentence) in the same commit.
