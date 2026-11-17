# Voice Alerts

An Orca plugin that says when an agent needs you, in one fixed format with empty parts dropped:

> {When}. {Who}, in {Where}, {How}: {What}.

For example: "2:41 PM. Claude agent, CEO brief, in orca, finished: Drafted the three-page brief." It stays quiet when you stop an agent yourself. Reply with Orca's voice dictation.

Linux and macOS. Speaks with [Piper](https://github.com/OHF-voice/piper1-gpl), played through `pw-play` on Linux and `afplay` on macOS. If Piper fails it falls back to the system voice: `spd-say` on Linux, `say` on macOS. Nothing leaves the machine.

macOS support has only been tested with stand-ins for its commands, not on a real Mac.

To install it, including Piper and the voice, follow [RUNBOOK.md](RUNBOOK.md).

- **Mute:** the status bar item mutes and stops speech. Plugin shortcuts do not fire while a terminal has focus, so it has no shortcut.
- **Settings:** Settings → Plugins → Voice Alerts: which alerts to speak, which parts of the sentence to say, and the rate.
- **Test:** run "Voice Alerts: Say a test phrase" from the command palette.

Limits:

- The agent type and What come from Orca's internal status store, which is undocumented and could change: the SQLite database `agent-hooks/last-status.db` from Orca 1.4.261, or `agent-hooks/last-status.json` before it. If it changes, those parts are dropped and the alert still plays. RUNBOOK.md has a check to run after each Orca upgrade.
- On Orca 1.4.261, What is usually left out. Orca saves its status database only every few minutes, so at alert time it holds an earlier turn, and the plugin will not read out a stale message. The agent type is still spoken.
- What is the first useful sentence of the agent's last message, the question it asked, or the tool it wants to use. It is read aloud, so anyone nearby hears it, and spoken sentences are written to the plugin log. "Say what happened" in Settings turns it off.
- Tool input is never read, and messages containing long key-like strings have their What dropped. That is a safeguard, not a guarantee against speaking something sensitive.
- Two agents with the same title and type in one workspace sound alike.

## Develop

```sh
orca plugin test .
orca plugin validate .
orca plugin dev watch .   # loads this folder into Orca; Ctrl-C unloads it
```
