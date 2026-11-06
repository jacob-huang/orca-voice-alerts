# Voice Alerts

An Orca plugin that says when an agent needs you: "Agent in webapps needs input", "... finished", "... failed". It only announces, and stays quiet when you stop an agent yourself. Reply with Orca's voice dictation.

Linux only. Speaks with [Piper](https://github.com/OHF-voice/piper1-gpl) and `pw-play`, falling back to `spd-say` (speech-dispatcher) if Piper fails. Nothing leaves the machine.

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
