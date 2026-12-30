# Voice Alerts

Voice Alerts is a plugin for Orca that tells you out loud when a coding agent needs you, has completed its work, or has failed. You can look away from the screen, and still know which agent to go to.

## Why use it

- **No lost time.** An agent that waits for an answer or an approval does nothing until you notice. The alert tells you at once.
- **You know which agent.** Each alert names the agent, the workspace, the machine and the task. This matters when you run many agents, or Orca on several machines.
- **You know what happened.** The alert says what the agent did, and what is still in progress, in the agent's own words when it can.
- **It stays on your machine.** Speech is made locally. No text and no sound leaves the machine. The plugin uses the network only to install Piper and to download its voices.

## What you hear

> 2:41 PM. Claude agent in orca on devbox1 completed. Task: CEO brief. Done: Drafted the three-page brief.

There are four kinds of alert. Each one has its own switch in Settings.

| Alert | It means | Example |
|---|---|---|
| **Needs input** | The agent waits for your answer, or for your approval to use a tool. Nothing happens until you act. | "2:41 PM. Codex agent in orca on devbox1 needs input. Task: worker 1018e. Which database should I use?" |
| **Failed** | The agent stopped with a failure. | "2:41 PM. Pi agent in webapps on devbox1 failed. Tests could not start." |
| **Completed** | The agent stopped, and nothing is left in progress. It is ready for more work. | "2:41 PM. Claude agent in orca on devbox1 completed. Task: CEO brief. Done: Drafted the three-page brief." |
| **Partly done** | The main agent stopped, but its sub-agents still run. This is information only: nothing needs you yet. | "2:41 PM. Claude agent in orca on devbox1 is partly done. Task: CEO brief. Done: Drafted the brief. Still in progress: 2 sub-agents." |

The plugin stays quiet when you stop an agent yourself, and when a state lasts less than 1.5 seconds, such as a quick permission prompt.

### The parts of an alert

Every alert uses the same order, in short sentences, so that the parts are easy to tell apart by ear. A part that is not known, or that you turned off, is left out.

> {When}. {Who} in {Where} on {Host} {How}. Task: {Task}. Done: {What}. Still in progress: {Rest}.

| Part | What it says | Example |
|---|---|---|
| When | The time of the event | 2:41 PM |
| Who | The kind of agent | Claude agent |
| Where | The workspace | orca |
| Host | The machine that the workspace is on: its host name, or the alias that you gave it | devbox1 |
| How | What happened | needs input, needs approval, is partly done, completed, failed |
| Task | The task of the agent: the title of a task that Orca dispatched to it, or else the title on its terminal tab | CEO brief |
| What | The agent's question, the tool it wants to use, or the first useful sentence of its last message | Drafted the three-page brief. |
| Rest | What still runs, after "is partly done" | 2 sub-agents |

## Features

- **Four kinds of alert,** each with its own switch. Turn off **Announce informational progress (partly done)** to hear only the alerts that need you.
- **A choice of voices:** six natural [Piper](https://github.com/OHF-voice/piper1-gpl) voices, or the voice of your system. You can also set the speech rate and the volume of the alerts.
- **A choice of sound output.** The alerts can play on a headset or on other speakers than the rest of your sound. You choose from a list of the outputs that the machine has. By default the alerts play on the system's sound output. This works on Linux with a Piper voice.
- **One alert at a time,** in order. A new alert never cuts off the one that plays. If alerts pile up, the plugin keeps the newest ones.
- **A backup voice.** If Piper or the chosen voice is missing, the system voice speaks the same alert. A broken voice does not cause silence.
- **Mute with one click.** The status bar item mutes the plugin and stops the speech that plays.
- **Several machines.** Each machine speaks for its own agents and names itself, by its host name or by an alias that you choose, such as "Office desktop". One machine can also speak for agents on the others.
- **Updates on its own.** Orca installs each new release. A release that asks for more access waits for your approval.

## Settings

Open Settings → Plugins → Voice Alerts. A change applies to the next alert. The sound output is not on this page: see [Sound output](#sound-output).

| Setting | What it does | Default |
|---|---|---|
| Muted | Stays silent. The status bar item changes this too. | Off |
| Announce when an agent needs input | Speaks the Needs input alert | On |
| Announce informational progress (partly done) | Speaks the Partly done alert | On |
| Announce when an agent completes | Speaks the Completed alert | On |
| Announce when an agent fails | Speaks the Failed alert | On |
| Say the time | Starts each alert with the time | On |
| Say the agent type | Names the kind of agent. Off, the alert says "An agent". | On |
| Say the agent's title | Adds the Task part | On |
| Say the machine | Adds the Host part | On |
| Computer alias | A name for this machine that is easier to hear than its host name, such as "Office desktop" | Empty |
| Machine name | Chooses the name that is said for this machine: **Computer alias** or **Host name**. With no alias set, the host name is said. | Computer alias |
| Announce agents on other machines | Off: each machine speaks only for its own agents. On: this machine also speaks for agents that its Orca reaches on other machines. | Off |
| Say what happened | Adds the What part. It reads part of the agent's message aloud, so anyone near you hears it. | On |
| Voice | Chooses the voice. See [Voices](#voices). | Ryan (high) |
| Install Piper | Installs Piper when this machine does not have it | On |
| Download missing voices | Downloads the Piper voices that this machine does not have, the chosen one first | On |
| Speech rate | From -100 (slowest) to 100 (fastest) | 0 |
| Volume | From 0 (silent) to 100 (normal). It changes only the alerts, not the system volume. | 100 |

**Computer alias** is useful when the host name is hard to hear, such as `devbox1`. With the alias "Office desktop", the alert says "Claude agent in orca on Office desktop completed". The alias can have letters, digits, spaces, hyphens and apostrophes, to a maximum of 40 characters. Other characters are left out. It applies to one machine, and it is said only while **Say the machine** is on. To hear the host name again, set **Machine name** to **Host name**: the alias stays in its box for later.

To hear the current voice, run **Voice Alerts: Say a test phrase**: click outside the terminal, press Ctrl+K on Linux or Cmd+J on macOS, and type "Voice Alerts". If the shortcut does nothing, Settings → Keyboard Shortcuts shows the key for **Switch worktree**. The mute has no shortcut, because plugin shortcuts do not work while a terminal has focus.

## Voices

| Voice | Quality | Notes |
|---|---|---|
| Ryan | High | The default |
| Lessac | High | |
| LJSpeech | High | |
| Cori | High | British English |
| Mei | High | Not from Piper's own list. Its sound is at 32,000 Hz; the other voices are at 22,050 Hz. |
| Lessac | Medium | A smaller download |
| Amy | Medium | A smaller download |
| System voice | | `spd-say` on Linux, `say` on macOS. It needs no Piper. |

The choice applies to one machine.

After you approve the plugin, it installs Piper if the machine does not have it, then downloads the voices: the chosen one first, then the others, 719 MB in all. This starts at the first agent event or command. The status bar shows **Piper installing**, then **Voice downloading**, and the system voice speaks meanwhile.

- **Python 3 is needed.** On macOS it comes with the Command Line Tools or Homebrew. The plugin does not install Python. Debian and Ubuntu do not need `python3-venv`: the plugin brings its own checked copy of pip.
- **On Linux, `pw-play` is needed to hear Piper.** The plugin cannot install a system package. Without it the status bar shows **Sound player missing**. On Debian or Ubuntu run `sudo apt install pipewire-bin`, then log out and in again.
- **Piper comes from the Python package index,** at one fixed version. The packages that it needs are not fixed.
- **Only checked voice files are kept.** The plugin has the size and the SHA-256 of each file, from one fixed revision of its repository. A file that differs is deleted.
- **A failure shows Voice missing.** The tooltip of the status bar item says why. The plugin tries again at a later alert, after 10 minutes or more.
- **You can turn both off** with **Install Piper** and **Download missing voices**. [RUNBOOK.md](RUNBOOK.md) has the commands to install by hand.

## Sound output

By default the alerts play on the system's sound output: the one that all other sound uses. To play them somewhere else, such as a headset:

1. Open the **Voice Alerts** panel. Its icon is a bell, in the bar of Orca's right sidebar.
2. Open the **Sound output** list. It shows **System default** and each sound output that the machine has now.
3. Choose one. The plugin says "Voice alerts play here" on it.

The list is read from the machine while the panel is shown, so a headset that you turn on appears in it. **Refresh** reads it at once. **Say a test phrase** speaks on the chosen output.

The choice applies to one machine. If the chosen output is not there, for example a headset that is off, the alert plays on the system's output, and the list shows the output as not connected. An alert is never lost because of this choice.

The command **Voice Alerts: Use the next sound output** does the same with no panel: each run moves to the next output, and after the last one to the system's output again.

This works on Linux with a Piper voice. On macOS, and with the system voice, the alerts always play on the system's output.

## Requirements and install

- Orca 1.4.272 or newer
- Linux or macOS
- Python 3, so that the plugin can install Piper. Piper plays through `pw-play` on Linux (`sudo apt install pipewire-bin` on Debian or Ubuntu) and `afplay` on macOS.

To install the plugin, Piper and the voices, follow [RUNBOOK.md](RUNBOOK.md). It is written so that an Orca agent can do the install for you. After that, Orca updates the plugin on its own. A new release reaches each machine within about 18 hours. A release that asks for more access, such as a new setting, waits in Settings → Plugins until you approve it.

You reply to an agent as usual: you type, or you use Orca's voice dictation. The plugin only speaks.

## Privacy

- All speech is made on the machine. No text and no sound is sent over the network.
- The plugin uses the network for two things: to install Piper from the Python package index, and to download voices from Hugging Face. Both see the machine's network address. No text and no data about you or your agents is sent. **Install Piper** and **Download missing voices** turn these off.
- The What part reads one sentence of an agent's message aloud, and anyone near you hears it. **Say what happened** turns it off.
- The plugin writes each spoken alert to its log, which Orca keeps on the machine.
- For a tool approval, the plugin speaks only the name of the tool, never its input, such as a command. It drops a message that holds a long string that looks like a key. These are safeguards, not a guarantee: a short password in a message can still be spoken.

## Limits

**What the alert can say**

- The "Done" sentence comes from the agent's last message. For a Claude agent on the same machine, the plugin reads it from Claude's own transcript. For other agents, and for agents on other machines, it comes from Orca's status store. Orca saves that store only every few minutes, so the sentence is usually left out there. The plugin does not read out a message from an earlier turn.
- "Is partly done" works for Claude agents, because Orca reports their main agent apart from their sub-agents. The number of sub-agents is left out when it is not known. A sub-agent that died without a finished mark is still counted.
- Agents in Orca's own chat, not in a terminal, get no "Done" sentence. It has not been checked if they get the agent type.
- The Task part is cut to six words. Two agents with the same task and type in one workspace sound alike.

**Several machines**

- A machine is named by its host name, such as `devbox1`, or by its **Computer alias**. Orca gives plugins no name for a remote machine. Thus, when **Announce agents on other machines** is on, an agent on a different machine is "on another machine", and the alias of that machine is not used. This setting has not been tried with a real remote agent.

**What has been tried**

- This version has run on Linux only. An earlier version was installed and heard on one Mac: macOS 26.7 on Apple silicon.
- Only the Ryan voice has been heard. The other Piper voices were checked only to make sound files.
- On Linux the volume setting has been heard with Piper and `pw-play`. For the backup voice, `spd-say -i`, the tests check its arguments only.
- The title of a dispatched task is tested with stand-in data only.
- The **Computer alias** and **Machine name** settings are covered by the tests only. They have not been set in Orca's Settings page or heard.

**Sound output**

- The choice of sound output has no effect on macOS, because its player, `afplay`, cannot choose an output. The list is turned off there. The choice also has no effect with the system voice, on either system. Thus when Piper fails and the system voice speaks, the alert plays on the system's output.
- The list is in a panel, not on the Settings page. Orca's Settings can show only a list that is the same on every machine.
- Orca does not tell a plugin when a list opens. The panel reads the outputs again every 3 seconds while it is shown. Thus a device that you just plugged in can take up to 3 seconds to show, or one press of **Refresh**.
- A sound output that was typed into the **Sound output** setting of version 0.5.0 is not kept. Choose it again in the panel.
- This has run on one Linux machine, with PipeWire 1.6.2 and two outputs. The check read where PipeWire sent the sound. Nobody listened to it. It has not been tried with a Bluetooth headset. The panel was drawn by Orca's check command, but it has not been seen in Orca's window.

**Files that can change**

- Orca's status store and Claude's transcript are not documented, and they could change. If one changes, the alert still plays, with fewer parts. RUNBOOK.md has a check to run after each Orca upgrade.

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

## License

MIT. See [LICENSE](LICENSE).
