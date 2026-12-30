# Runbook: install Voice Alerts on another machine

For an Orca Claude Code agent. Installs the plugin and its Piper voice on this machine, then checks that it speaks. Afterwards Orca updates the plugin on its own when a new version is released. Takes a few minutes; downloads about 300 MB. No root is needed unless step 2 finds missing packages.

The plugin comes from `jacob-huang/orca-voice-alerts`, so Orca names it `jacob-huang.voice-alerts`. To install a fork, use the fork's owner and repository everywhere below, with the owner in lower case in the plugin name.

Stop and tell the person if a step fails in a way not covered under Troubleshooting. Do not work around it.

## 1. Check this machine qualifies

The plugin needs **Linux with PipeWire** or **macOS**. On anything else, stop and say so.

**macOS support has been run on only one Mac** (macOS 26.7, Apple silicon, Orca 1.4.250 and 1.4.261). Tell the person that before starting. If this is a Mac, report anything that differs from this runbook when you finish.

Use `orca` inside an Orca terminal. Elsewhere on Linux use `orca-ide`, because bare `orca` is usually the GNOME screen reader, and starting it talks over the desktop. Below, `orca` means whichever applies.

```sh
uname -s                   # Linux or Darwin
orca --version             # 1.4.272 or newer
orca status
command -v python3 git gh
python3 -m venv --help >/dev/null && echo venv ok
```

Then, on Linux only:

```sh
command -v pw-play         # required
command -v pw-dump         # lists the sound outputs, for the Sound output list; it comes with pw-play
command -v spd-say         # backup voice, optional but recommended
```

On macOS, `afplay` and `say` come with the system. Check them with `ls /usr/bin/afplay /usr/bin/say`.

## 2. Install anything missing

Ask the person before installing system packages.

Ubuntu or Debian:

```sh
sudo -A apt install pipewire-bin python3-venv speech-dispatcher speech-dispatcher-espeak-ng
```

Without `spd-say`, alerts still work but nothing speaks if Piper fails.

macOS, with [Homebrew](https://brew.sh):

```sh
brew install python gh
```

## 3. Let Orca read the repository

Orca installs and updates the plugin straight from GitHub with this machine's Git credentials, and never prompts for them. The repository is private, so `gh` must be logged in to an account with access, and Git must ask `gh` for GitHub credentials:

```sh
gh auth status
gh repo view jacob-huang/orca-voice-alerts --json name   # fails without access
gh auth setup-git
```

`gh auth setup-git` adds a GitHub credential helper to the person's global Git config; tell them it did.

No clone is needed: Orca keeps its own copy of the plugin.

## 4. Install Piper and the voices

The plugin looks in exactly these paths. Ryan is the voice it uses by default. The others are the other choices of the **Voice** setting; leave them out to save about 570 MB. If the person then chooses one of them, the plugin downloads that voice itself, from version 0.5.6. See [Voices that the plugin downloads](#voices-that-the-plugin-downloads).

**Turn off onnxruntime's telemetry first.** Piper runs its voices on onnxruntime. Its builds (1.31.1 and 1.32.0 seen, and likely others) queue a Microsoft telemetry event each time Piper or its downloader starts, with a device id, the program's path (which holds the user name), the CPU and the OS, to send to `mobile.events.data.microsoft.com`. The switch `ORT_DISABLE_TELEMETRY=1` stops it. The plugin sets it on every Piper run from version 0.5.3. Make it this machine's default, so that the commands below and any other use of Piper are covered too:

```sh
export ORT_DISABLE_TELEMETRY=1
# For later shells: ~/.zprofile on macOS, ~/.profile on Linux.
profile=~/.profile; [ "$(uname -s)" = Darwin ] && profile=~/.zprofile
grep -qs ORT_DISABLE_TELEMETRY "$profile" || echo 'export ORT_DISABLE_TELEMETRY=1' >> "$profile"
# Linux only: for programs the desktop starts, Orca among them, from the next login.
if [ "$(uname -s)" = Linux ]; then
  mkdir -p ~/.config/environment.d
  echo 'ORT_DISABLE_TELEMETRY=1' > ~/.config/environment.d/90-onnxruntime-telemetry.conf
fi
```

Tell the person which files this changed.

```sh
python3 -m venv ~/.local/share/piper/venv
~/.local/share/piper/venv/bin/pip install piper-tts
mkdir -p ~/.local/share/piper/voices
cd ~/.local/share/piper/voices
~/.local/share/piper/venv/bin/python -m piper.download_voices en_US-ryan-high en_US-lessac-high en_US-ljspeech-high en_GB-cori-high en_US-lessac-medium en_US-amy-medium
cd -
```

The voice Mei is not in Piper's own list, so the command above cannot fetch it. It comes from its maker's repository on Hugging Face, at a fixed revision, about 125 MB. Its licence there is GPL-3.0. Leave it out if the person does not want it:

```sh
cd ~/.local/share/piper/voices
mei=https://huggingface.co/VINUK/piper-gpl-revamped-voices/resolve/1dfd49923c527223c0eec74e37f23a93833bddf0/en/en_US/mei/high_extened
curl -fL -O "$mei/en_US-mei-high.onnx" -O "$mei/en_US-mei-high.onnx.json"
shasum -a 256 -c <<'EOF'
d44b3ae5448f3032f5aee17bb8c187239133e7865161dc0d8f0d8f852d549832  en_US-mei-high.onnx
b46f3f2b03e91b0d2a623256959b0c79f4e1bdcdf443f19092778a535e0b7d9a  en_US-mei-high.onnx.json
EOF
cd -
```

Both lines must end with `OK`. If one does not, delete both `en_US-mei-high` files, stop, and tell the person: the files are not the ones that were checked for this plugin.

Check it directly, which should be audible:

```sh
echo "Piper is working." | ~/.local/share/piper/venv/bin/piper \
  --model ~/.local/share/piper/voices/en_US-ryan-high.onnx --output_file /tmp/voice-alerts-check.wav
if [ "$(uname -s)" = Darwin ]; then afplay /tmp/voice-alerts-check.wav; else pw-play /tmp/voice-alerts-check.wav; fi
rm -f /tmp/voice-alerts-check.wav
```

Check that nothing was queued. onnxruntime keeps its queue in a folder named `.onnxruntime` under `Microsoft/DeveloperTools`, in `~/.cache` on Linux. This should print nothing:

```sh
find ~/.cache ~/Library/Caches -maxdepth 4 -type d -path '*Microsoft/DeveloperTools/.onnxruntime' 2>/dev/null
```

If it prints a folder, Piper ran at some point without the switch, on this or an earlier install. Delete the folder, which holds the queued events and the device id, and tell the person. Then check that `echo $ORT_DISABLE_TELEMETRY` prints `1`, and run the check above again.

## 5. Install the plugin

If `orca plugin list` shows `local.voice-alerts`, this machine runs Voice Alerts from a development folder. Remove it first, or every alert is spoken twice. Its settings do not carry over, so tell the person to set them again.

```sh
orca plugin dev unload local.voice-alerts --json   # only if it is listed
```

Add the repository as a plugin catalog, which is what lets Orca update the plugin when a new version is released:

```sh
orca plugin catalog add jacob-huang/orca-voice-alerts --json
```

It stops with `approval_required` (exit 3), which is expected, because a catalog decides which repository Orca installs and updates plugins from. Show the person the repository it names. If they accept, run the same command again with `--approve <fingerprint>`, using the fingerprint Orca printed, never one from anywhere else.

Then install the plugin from it:

```sh
orca plugin install jacob-huang.voice-alerts --json
```

This also stops with `approval_required` (exit 3). It prints what the plugin may do and an `approvalFingerprint` for this machine:

- runs its own code as a Node process under the person's account
- gets agent status changes
- reads the person's projects and workspaces (names, branches, paths and agent status) and the terminals in them
- reads and changes its own settings
- stores data in its own storage folder (the chosen sound output)

Show the person this list. If they asked for this install and accept it, run the command again with `--approve <fingerprint>`, again using only the fingerprint Orca printed.

Install by that name, not as `orca plugin install jacob-huang/orca-voice-alerts`: a direct Git install works, but Orca never updates it on its own.

- `plugin_system_disabled`: the person must click **Turn on plugins** in Settings → Plugins.
- `git_auth_failed`: Git on this machine cannot read the repository. Repeat step 3.
- The catalog lists no Voice Alerts, or install cannot find it: nothing has been released yet. Someone with the repository must run `scripts/release.py` (see README.md).

## 6. Verify it speaks

Ask the person to run **Voice Alerts: Say a test phrase**: click outside the terminal, such as on the sidebar, press **Ctrl+K** on Linux or **Cmd+J** on macOS, type `Voice Alerts` and pick it. Inside a terminal Ctrl+K clears the screen instead, and Ctrl+Shift+J switches to the chat view. If the shortcut does nothing, Settings → Keyboard Shortcuts shows the key for **Switch worktree**. Then:

```sh
orca plugin logs jacob-huang.voice-alerts | grep -E 'say:|failed' | tail -5
```

Passing means all of these:

1. The log shows `say: Voice alerts are working`.
2. The log has no `Piper failed` or `speech failed` line.
3. The status bar shows **Voice on**.
4. **The person says they heard it.** An agent cannot hear speakers, so ask them.

Also tell the person that when your turn ends, the plugin should announce it, such as "Claude agent in webapps on devbox1 completed", with the name of this machine. Hearing that confirms that real alerts work too. If you run in Orca's own chat rather than a terminal, it can say "An agent in webapps on devbox1 completed" without the agent type: Orca's status store has no row for chat sessions, so the log shows `no fresh details` for a pane key starting `structured-agent-session-`. That is expected, and still passes.

## Using it

Every alert uses one format, with empty parts dropped: **{When}. {Who} in {Where} on {Host} {How}. Task: {Task}. Done: {What}. Still in progress: {Rest}.**

| Event | Spoken |
|---|---|
| Completed, with nothing left | "2:41 PM. Claude agent in orca on devbox1 completed. Task: CEO brief. Done: Drafted the three-page brief." |
| The main agent stopped, and its sub-agents still run | "2:41 PM. Claude agent in orca on devbox1 is partly done. Task: CEO brief. Done: Drafted the brief. Still in progress: 2 sub-agents." |
| Asked a question | "2:41 PM. Codex agent in orca on devbox1 needs input. Task: worker 1018e. Which database should I use?" |
| Waiting on a tool | "2:41 PM. Claude agent in orca on devbox1 needs approval. Task: CEO brief. It wants to use Bash." |
| Failed | "2:41 PM. Pi agent in webapps on devbox1 failed. Tests could not start." |
| Nothing else known | "2:41 PM. An agent in orca on devbox1 completed." |

The machine is the one that the workspace is on, named by its host name. To say a different name, type it in **Computer alias** in Settings: the alert then says, for example, "on Office desktop". **Machine name** changes between the alias and the host name. Each machine speaks only for its own agents. To make one machine speak for agents that its Orca reaches on other machines, turn on **Announce agents on other machines** in Settings. Such an agent is "on another machine", because Orca gives plugins no name for it.

"Is partly done" is information only: nothing needs the person yet. To hear only alerts that need attention, turn off **Announce informational progress (partly done)** in Settings.

Task is the title of the task that Orca dispatched to the agent, or else the title on its terminal tab.

It stays silent when the person stops an agent themselves. The status bar item mutes it and stops speech. Settings → Plugins → Voice Alerts turns each alert and each part of the sentence on or off, and sets the voice, the speech rate and the volume. The alerts play on the system's sound output unless the person chooses another. On Linux with a Piper voice, the **Voice Alerts** panel in Orca's right sidebar, with the bell icon, has a **Sound output** list of the outputs that the machine has. Replies are typed, or spoken through Orca's voice dictation.

**Tell the person** that What reads part of the agent's messages aloud and writes them to the plugin log, and that they can turn it off with **Say what happened**.

To change voice, choose one in the **Voice** setting: Ryan, Lessac, LJSpeech, Cori or Mei in high quality, Lessac or Amy in medium quality, or the system voice. The choice applies to this machine only, and to the next alert. To add a voice to the list, see `docs/architecture/guides/change-the-voice.md`.

## Updates

Orca updates the plugin on its own, as long as its plugin updates are left on automatic, the default. It checks its catalogs when it starts and every 6 hours, and installs a release once the release has been listed for 12 hours, a wait Orca applies to every catalog except its official one. So a new release reaches a machine within about 18 hours.

An update that asks for no new access keeps the person's approval. One that asks for more (a new capability, command, status bar item or setting, or a higher execution level) is held: Orca leaves the running version alone and shows the update in Settings → Plugins for the person to review.

To update right away, which also shows the approval a held update needs:

```sh
orca plugin update jacob-huang.voice-alerts --json
```

### Voices that the plugin downloads

From version 0.5.6 the plugin downloads the chosen Piper voice when this machine does not have it. Nothing needs to be run by hand. The person chooses the voice in Settings, and the status bar shows **Voice downloading** and then **Voice on**. The system voice speaks during the download. The log has `downloading the voice <model>` and then `voice downloaded: <model>`.

- The plugin downloads only the chosen voice, from Hugging Face, 63 to 129 MB. It has the address at a fixed revision, the size and the SHA-256 of each file, and it deletes a file that differs.
- It downloads nothing on a machine without Piper, and nothing while **Download a missing voice** is off. After you install Piper, the download starts at the next alert, test phrase or setting change. Version 0.5.6 needs `orca plugin restart jacob-huang.voice-alerts --json` first.
- If the download fails, the status bar shows **Voice missing**. Its tooltip and the log line `voice download failed` say why. The plugin tries again at a later alert, after 10 minutes or more. After a file that was not the checked one, it tries again only when its worker starts again.
- The update to 0.5.6 waits for approval, because it has a new setting. **Tell the person** that from this version the plugin uses the network to download a chosen voice, and that the setting turns this off.

### Voices added by a release, by hand

Use this on a version before 0.5.6, on a machine that cannot reach Hugging Face from Orca, or while **Download a missing voice** is off.

An update brings only the plugin, so a voice that a release adds to the **Voice** setting is missing on every machine installed before it. Version 0.4.0 added Lessac (high), LJSpeech and Cori. Choosing a missing voice makes the system voice speak. From 0.4.1 the status bar then shows **Voice missing** and the log says `voice missing`; in 0.4.0 the only sign is `Piper failed, using the system voice` with `Unable to find voice` in the log.

Download the voices again. This fetches only the ones that are missing, about 115 MB for each high-quality voice. Piper's downloader takes the newest files of Piper's repository, and that repository retrains voices: on 2026-11-29 its Amy was not the Amy that the plugin downloads. The plugin never replaces a voice that is on the machine.

```sh
~/.local/share/piper/venv/bin/python -m piper.download_voices --download-dir ~/.local/share/piper/voices \
  en_US-ryan-high en_US-lessac-high en_US-ljspeech-high en_GB-cori-high en_US-lessac-medium en_US-amy-medium
ls ~/.local/share/piper/voices/*.onnx
```

Version 0.5.5 added Mei. That command does not fetch it, because Mei is not in Piper's own list. If the person wants Mei, run its download and its check from step 4.

Then verify as in step 6, with the person's chosen voice.

### Telemetry on machines installed before 0.5.3

Versions before 0.5.3 start Piper without `ORT_DISABLE_TELEMETRY=1`, so each alert queued a Microsoft telemetry event. Updating the plugin stops new ones, but leaves what is queued. On each such machine, do the telemetry part of step 4: make the switch the default, then check for the `.onnxruntime` folder and delete it.

## After upgrading Orca

What comes from Orca's own status store, which is undocumented and can change in any release. So does the agent type, when Orca's agent list does not have the agent. Orca 1.4.261 and later keep it in the SQLite database `agent-hooks/last-status.db`, with one row per pane keyed `entry`, a NUL byte, then the pane key. Earlier versions wrote `agent-hooks/last-status.json`. The plugin reads the database when it exists, else the JSON file.

Run this check after every Orca upgrade. It opens the database read-only and prints field names and counts only, never message text.

```sh
orca --version
python3 - <<'EOF'
import json, os, platform, sqlite3
base = os.path.expanduser('~/Library/Application Support/orca' if platform.system() == 'Darwin' else '~/.config/orca')
hooks = os.path.join(base, 'agent-hooks')
db_path, json_path = os.path.join(hooks, 'last-status.db'), os.path.join(hooks, 'last-status.json')

def fail(why):
    print('FAIL:', why)
    raise SystemExit(1)

try:
    if os.path.exists(db_path):
        print('reading', db_path)
        db = sqlite3.connect(f'file:{db_path}?mode=ro', uri=True)
        rows = db.execute("SELECT key, value FROM rows WHERE key LIKE 'entry' || char(0) || '%'").fetchall()
        entries = {key.split('\0', 1)[1]: json.loads(value) for key, value in rows}
    elif os.path.exists(json_path):
        print('reading', json_path)
        entries = json.load(open(json_path))['entries']
    else:
        others = sorted(n for n in os.listdir(hooks) if n.startswith('last-status')) if os.path.isdir(hooks) else []
        fail('neither last-status.db nor last-status.json exists' + (f'; Orca now has {", ".join(others)}' if others else ''))
except Exception as error:
    fail(f'not the expected layout ({type(error).__name__}: {error})')
if not isinstance(entries, dict) or not entries:
    fail('no entries; start an agent, let it finish a turn, and run this again')
found = {'receivedAt': 0, 'state': 0, 'agentType': 0, 'lastAssistantMessage': 0, 'interactivePrompt': 0, 'toolName': 0}
for entry in entries.values():
    payload = entry.get('payload')
    payload = json.loads(payload) if isinstance(payload, str) else payload or {}
    found['receivedAt'] += isinstance(entry.get('receivedAt'), (int, float))
    found['agentType'] += bool(payload.get('agentType') or entry.get('source'))
    for key in ('state', 'lastAssistantMessage', 'interactivePrompt', 'toolName'):
        found[key] += key in payload
print(f'{len(entries)} entries; entries with each field:', found)
if found['receivedAt'] < len(entries) or found['state'] < len(entries):
    fail('receivedAt or state is missing, so the plugin treats every entry as stale')
if not found['agentType'] or not found['lastAssistantMessage']:
    fail('no entry has an agent type or a last message')
print('PASS')
EOF
```

Passing means it prints `PASS`. `interactivePrompt` and `toolName` show up only after an agent has asked a question or waited on a tool, so a count of 0 for them alone is not a failure.

Then confirm it with a real agent: let one finish a turn, wait 5 seconds, and run:

```sh
orca plugin logs jacob-huang.voice-alerts | grep -E 'say:|no fresh details' | tail -3
```

The last `say:` line should name the agent type, such as `Claude agent`, and there should be no `could not read Orca's status database` line.

**Known limit on Orca 1.4.261:** Orca saves the database in batches, about every 3 minutes, not on each status change. When an alert fires, the database usually still holds an earlier state, so the plugin leaves out What rather than read out an earlier turn's message. The log then shows `no fresh details ... file has working`, and that is expected. The agent type does not go stale, so it is still spoken. For a Claude agent on the same machine, the plugin reads the message from Claude's own transcript, so What is still spoken. For other agents, What comes back only when Orca puts the agent's last message in the status event, or saves the database on each change. If a later Orca does either, `no fresh details` lines should stop and the What should come back.

On `FAIL`, alerts still play, but they leave out What, and the agent type when Orca's agent list does not have the agent. Tell the person, and do not edit Orca's files. The plugin's reader is `src/details.ts`, and it needs updating to match the new format.

## Troubleshooting

| Symptom | Cause and fix |
|---|---|
| Log has `Piper failed, using the system voice` and the voice sounds different | Piper or the voice is missing or broken. The log line says which. Repeat step 4 and check the paths. `Unable to find voice` means the chosen voice is not on the machine: see the two rows below. |
| Status bar shows **Voice missing** | The chosen voice is not on this machine, and the plugin did not download it, so the system voice speaks. The tooltip names the file that is absent, and the reason if a download failed. `orca plugin logs jacob-huang.voice-alerts` has the same reason after `voice download failed`. `Piper is not installed on this machine`: do step 4, then run the test phrase. The log has this reason after `cannot download the voice`. `the server answered …`, `fetch failed` or `no data for 60 seconds`: the machine did not reach Hugging Face; the plugin tries again at an alert 10 minutes later or more. `is not the checked file`: the file at the source changed, so do not install it by hand, and tell the person. No reason in the tooltip: **Download a missing voice** is off, or the version is before 0.5.6. To install the voice by hand, see [Voices added by a release, by hand](#voices-added-by-a-release-by-hand); the next alert clears the warning. |
| Status bar shows **Voice downloading** for many minutes | The download is slow, or it waits for data. A download with no data for 60 seconds stops, and the status bar then shows **Voice missing** with the reason. The folder `~/.local/share/piper/voices` has a hidden file that ends in `.part` while a download runs; `ls -la` shows it grow. |
| Status bar shows **Voice failed** | Piper and the system voice both failed. Run step 4's check by hand. Mute and unmute to clear it. |
| No `say:` line after the test phrase, right after removing the development copy | Seen once: real alerts spoke, but the command did not reach the installed copy until its worker restarted. Run `orca plugin restart jacob-huang.voice-alerts --json` and try again. |
| No `say:` line after the test phrase | The plugin is not running. `orca plugin list --json` shows its `status`: `pending` means it waits for approval, so repeat the install in step 5; `errored` means its worker failed, and `orca plugin logs jacob-huang.voice-alerts` says why. |
| A new release has not arrived | Orca waits 12 hours after it first sees a release, and checks every 6 hours. Run `orca plugin update jacob-huang.voice-alerts --json` to update now. If it stops with `approval_required`, the release asks for more access: show the person what it lists before approving. `git_auth_failed` means repeat step 3. |
| Too many alerts while running a fleet of agents | "Completed" fires for every agent turn, including short-lived workers. Turn off **Announce when an agent completes** in Settings. |
| Alerts never include What | The plugin cannot read Orca's status store or the Claude agent's transcript, whose formats are undocumented. The agent type comes from Orca's agent list first, so it is usually still spoken. The log says `no fresh details`, or once `could not read Orca's status database`. Run the check under [After upgrading Orca](#after-upgrading-orca). On macOS the plugin reads `~/Library/Application Support/orca/agent-hooks/`, which one Mac confirmed. Agents in Orca's own chat never get What; see step 6. |
| `say:` line and no errors, but no sound | Wrong output device or low volume. Check `wpctl status` on Linux, or Sound settings on macOS. On Linux, if the Sinks list shows only **Dummy Output**, the machine has no sound output now: a screen sleeps, or a device is unplugged. Check also the **Sound output** list in the Voice Alerts panel: the log line that starts with `sound output:` says where the alerts play. |
| Alerts play on the wrong speakers, though a **Sound output** is chosen | The Voice Alerts panel says why, and so does the log, in a line that starts with `sound output:`. `is not connected now` means the machine does not have the chosen output: the device is off or unplugged. `The system voice always plays on the system's sound output` and `on Linux only` mean the choice has no effect there: it needs Linux and a Piper voice. If the log has `Piper failed`, the system voice spoke, and it always uses the system's output. |
| The **Sound output** list lacks a device | The list has the outputs that PipeWire has now. Compare it with the Sinks list of `wpctl status`. A device that is absent there is off, unplugged or asleep. Press **Refresh** after it is back. |
| `piper.download_voices` prints nothing for many minutes, and no new `.onnx` file appears | Its connection died, and the downloader sets no network timeout, so it waits forever. Stop it with Ctrl-C and run it again: voices already downloaded are skipped. If it stalls again, add a timeout: `~/.local/share/piper/venv/bin/python -c "import socket,sys,runpy; socket.setdefaulttimeout(30); sys.argv[0]='download_voices'; runpy.run_module('piper.download_voices', run_name='__main__')" <voices>`. |
| A USB speaker or speakerphone is plugged in, but `wpctl status` lists it only under Sources, not Sinks | Linux only. The USB bus has no room for its speaker stream. `journalctl -k | grep -i bandwidth` shows `Not enough bandwidth for altsetting` and `usb_set_interface failed (-28)`. It happens with a USB 1.1 (12M in `lsusb -t`) audio device behind a hub that has one translator for all its slow devices (`Single TT` in `lsusb -v`), such as a KVM switch's hub shared with a keyboard, mouse receiver or security key. Some host controllers refuse where others manage: seen on an Intel 800 Series controller, while the same device and KVM worked on three other machines. A USB3 port does not help, because a USB 1.1 device always travels on the USB 2.0 wires. Fix: put a separate USB hub between the KVM and the device, so the device gets that hub's translator to itself, or plug it straight into the computer. Then choose it in the **Sound output** list. |
| The sound output that was set in version 0.5.0 is gone | Version 0.5.0 kept a typed name in a setting. Later versions keep the choice from the panel in the plugin's own store, and do not read the old setting. Choose the output again in the panel. |
| `orca plugin types` or `plugin create` fails with `ENOENT ... orca.d.ts` | Seen on 1.4.251 AppImage builds. It only affects type-checking; the tests and plugin still run. |
| Plugin missing after restarting Orca | Not tested. Run `orca plugin list`, and repeat the install in step 5 if it is gone. |
| Worker's `spd-say` hangs until a 5 minute timeout | Orca starts workers with a reduced environment. `speechEnv()` in `src/speaker.ts` already sets `XDG_RUNTIME_DIR`; check it is still there. |

## Remove it

```sh
orca plugin uninstall jacob-huang.voice-alerts --json
orca plugin catalog list --json    # find the Voice Alerts catalog's id
orca plugin catalog rm <id> --json
rm -rf ~/.local/share/piper    # only if nothing else uses Piper
```
