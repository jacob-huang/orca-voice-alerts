# Voice Alerts

An Orca plugin that says when an agent needs you, in one fixed format with empty parts dropped:

> {When}. {Who}, in {Where}, {How}: {What}.

For example: "2:41 PM. Claude agent, CEO brief, in orca, finished: Drafted the three-page brief." It stays quiet when you stop an agent yourself. Reply with Orca's voice dictation.

Linux and macOS. Speaks with [Piper](https://github.com/OHF-voice/piper1-gpl), played through `pw-play` on Linux and `afplay` on macOS. If Piper fails it falls back to the system voice: `spd-say` on Linux, `say` on macOS. Nothing leaves the machine.

macOS support has been installed and heard on one real Mac: macOS 26.7 on Apple silicon, with Orca 1.4.250 and 1.4.261.

To install it, including Piper and the voice, follow [RUNBOOK.md](RUNBOOK.md). Orca then updates it on its own: a new release reaches each machine within about 18 hours, and one that asks for more access waits for approval in Settings → Plugins.

- **Mute:** the status bar item mutes and stops speech. Plugin shortcuts do not fire while a terminal has focus, so it has no shortcut.
- **Settings:** Settings → Plugins → Voice Alerts: which alerts to speak, which parts of the sentence to say, the rate, and the volume of the alerts.
- **Test:** run "Voice Alerts: Say a test phrase": with focus outside the terminal, press Ctrl+K on Linux or Cmd+J on macOS and type "Voice Alerts". Settings → Keyboard Shortcuts shows the key for **Switch worktree** elsewhere.

Limits:

- The agent type and What come from Orca's internal status store, which is undocumented and could change: the SQLite database `agent-hooks/last-status.db` from Orca 1.4.261, or `agent-hooks/last-status.json` before it. If it changes, those parts are dropped and the alert still plays. RUNBOOK.md has a check to run after each Orca upgrade.
- On Orca 1.4.261, What is usually left out. Orca saves its status database only every few minutes, so at alert time it holds an earlier turn, and the plugin will not read out a stale message. The agent type is still spoken.
- Agents in Orca's own chat, not in a terminal, get neither the agent type nor What. Orca's status store has no row for chat sessions.
- What is the first useful sentence of the agent's last message, the question it asked, or the tool it wants to use. It is read aloud, so anyone nearby hears it, and spoken sentences are written to the plugin log. "Say what happened" in Settings turns it off.
- Tool input is never read, and messages containing long key-like strings have their What dropped. That is a safeguard, not a guarantee against speaking something sensitive.
- Two agents with the same title and type in one workspace sound alike.
- On Linux the volume setting has been heard with Piper and `pw-play`. The backup voice, `spd-say -i`, is tested with stand-in commands only.

## Develop

```sh
orca plugin test .
python3 -m unittest discover -s scripts   # the release script's tests
orca plugin validate .
orca plugin dev watch .   # loads this folder into Orca; Ctrl-C unloads it
```

On a machine that also has the installed plugin, disable it while developing (`orca plugin disable jacob-huang.voice-alerts`), or each alert is spoken twice. Enabling it again asks for approval again.

For the design, read [the architecture library](docs/architecture/README.md).

## Release

```sh
python3 scripts/release.py 0.2.0
```

It runs the tests, sets `version` in `orca-plugin.json`, commits and tags `v0.2.0`, and adds the release to `orca-catalog.json` in a second commit. Then it pushes both commits and the tag together, and creates the GitHub release. Run it in an Orca terminal (elsewhere, set `ORCA_CLI` to Orca's CLI), with a clean tree, on the branch Orca installs from (`main`). If anything fails before the push, it puts the branch back as it was. `--no-push` stops before pushing.

Orca installs from `orca-catalog.json`, not from GitHub releases: each machine that added this repository as a catalog installs the newest release listed there. Releases stay listed, newest first, so an Orca too old for the newest can still install an earlier one.

### Forks and copies

`orca-catalog.json` names whatever repository `origin` points to when the release script runs. In a fork, or a copy pushed to another host, the first release rewrites it to name the fork. It keeps earlier releases whose commits the fork has. Then install from the fork, following RUNBOOK.md with its owner and repository: `orca plugin catalog add <owner>/<repo>` and `orca plugin install <owner>.voice-alerts`, with the owner in lower case. Releasing from a branch other than `main` also needs `--ref <branch>` on `catalog add`.

Keep `orca-catalog.json` out of pull requests to the repository you forked, since your copy names your fork.
