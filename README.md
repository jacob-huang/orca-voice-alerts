# Voice Alerts

An Orca plugin that says when an agent needs you: "Agent in webapps needs input", "... finished", "... failed". It only announces, and stays quiet when you stop an agent yourself. Reply with Orca's voice dictation.

Linux and macOS. Speaks with [Piper](https://github.com/OHF-voice/piper1-gpl), played through `pw-play` on Linux and `afplay` on macOS. If Piper fails it falls back to the system voice: `spd-say` on Linux, `say` on macOS. Nothing leaves the machine.

macOS support has only been tested with stand-ins for its commands, not on a real Mac.

To install it, including Piper and the voice, follow [RUNBOOK.md](RUNBOOK.md).

- **Mute:** the status bar item mutes and stops speech. Plugin shortcuts do not fire while a terminal has focus, so it has no shortcut.
- **Settings:** Settings → Plugins → Voice Alerts: which alerts to speak, and the rate.
- **Test:** run "Voice Alerts: Say a test phrase" from the command palette.

Limits: alerts name the workspace, so two agents in one workspace sound alike. The agent's actual question is not read out, because the status event carries no text.

## Develop

```sh
orca plugin test .
orca plugin validate .
orca plugin dev watch .   # loads this folder into Orca; Ctrl-C unloads it
```
