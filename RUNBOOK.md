# Runbook: install Voice Alerts on another machine

For an Orca Claude Code agent. Installs the plugin and its Piper voice on this machine, then checks that it speaks. Takes a few minutes; downloads about 300 MB. No root is needed unless step 2 finds missing packages.

Stop and tell the person if a step fails in a way not covered under Troubleshooting. Do not work around it.

## 1. Check this machine qualifies

The plugin needs **Linux with PipeWire** or **macOS**. On anything else, stop and say so.

**macOS support has not been run on a real Mac.** Tell the person that before starting. If this is a Mac, report anything that differs from this runbook when you finish.

Use `orca` inside an Orca terminal. Elsewhere on Linux use `orca-ide`, because bare `orca` is usually the GNOME screen reader, and starting it talks over the desktop. Below, `orca` means whichever applies.

```sh
uname -s                   # Linux or Darwin
orca --version             # 1.4.248 or newer
orca status
command -v python3 git gh
python3 -m venv --help >/dev/null && echo venv ok
```

Then, on Linux only:

```sh
command -v pw-play         # required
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

## 3. Get the plugin

The repository is private, so `gh` must be logged in to an account with access (`gh auth status`).

```sh
mkdir -p ~/Documents/webapps
gh repo clone jacob-huang/orca-voice-alerts ~/Documents/webapps/orca-voice-alerts
cd ~/Documents/webapps/orca-voice-alerts
```

Any folder works. Orca loads the plugin from it, so leave it in place afterwards.

## 4. Install Piper and the voices

The plugin looks in exactly these paths. Ryan is the voice it uses. Lessac and Amy are alternatives; leave them out to save 122 MB.

```sh
python3 -m venv ~/.local/share/piper/venv
~/.local/share/piper/venv/bin/pip install piper-tts
mkdir -p ~/.local/share/piper/voices
cd ~/.local/share/piper/voices
~/.local/share/piper/venv/bin/python -m piper.download_voices en_US-ryan-high en_US-lessac-medium en_US-amy-medium
cd -
```

Check it directly, which should be audible:

```sh
echo "Piper is working." | ~/.local/share/piper/venv/bin/piper \
  --model ~/.local/share/piper/voices/en_US-ryan-high.onnx --output_file /tmp/voice-alerts-check.wav
if [ "$(uname -s)" = Darwin ]; then afplay /tmp/voice-alerts-check.wav; else pw-play /tmp/voice-alerts-check.wav; fi
rm -f /tmp/voice-alerts-check.wav
```

## 5. Test and load the plugin

```sh
orca plugin validate . --json
orca plugin test .            # expect every test to pass
orca plugin dev load . --json
```

Loading stops with `approval_required` (exit 3), which is expected. It prints what the plugin may do and an `approvalFingerprint` for this machine:

- runs its own code as a Node process under the person's account
- reads agent status, and workspace names and terminals
- reads and changes its own settings

Show the person this list. If they asked for this install and accept it, run the command again with the fingerprint Orca printed, never one from anywhere else:

```sh
orca plugin dev load . --approve <fingerprint> --json
```

`plugin_system_disabled` means the person must click **Turn on plugins** in Settings → Plugins.

## 6. Verify it speaks

Wait 6 seconds after loading, because alerts stay quiet for the first 5. Then fire a fake agent going from working to blocked:

```sh
WS=$(orca worktree current --json 2>/dev/null | python3 -c "
import sys, json
try:
    r = json.load(sys.stdin)['result']
    print(json.dumps((r.get('worktree') or r)['id']))
except Exception:
    print('null')
")
# A new pane each run: the plugin stays quiet when a pane it knows repeats its state.
PANE="probe:$(date +%s)"
for s in working blocked; do
  orca plugin dev emit . agent.status.changed \
    --data "{\"workspaceId\":$WS,\"paneKey\":\"$PANE\",\"state\":\"$s\",\"receivedAt\":$(date +%s)000}" --json
done
```

Outside an Orca workspace `WS` is `null`, and it says "An agent" instead of naming a workspace. That still passes.

After about 4 seconds:

```sh
orca plugin logs local.voice-alerts | grep -E 'say:|failed' | tail -5
```

Passing means all of these:

1. The log shows a `say:` line ending in `needs input.`, such as `say: 2:41 PM. Agent in webapps needs input.` The fake event has no agent behind it, so no type, title or What is expected.
2. The log has no `Piper failed` or `speech failed` line.
3. The status bar shows **Voice on**.
4. **The person says they heard it.** An agent cannot hear speakers, so ask them.

## Using it

Every alert uses one format, with empty parts dropped: **{When}. {Who}, in {Where}, {How}: {What}.**

| Event | Spoken |
|---|---|
| Finished | "2:41 PM. Claude agent, CEO brief, in orca, finished: Drafted the three-page brief." |
| Asked a question | "2:41 PM. Codex agent, worker 1018e, in orca, needs input: Which database should I use?" |
| Waiting on a tool | "2:41 PM. Claude agent, CEO brief, in orca, needs approval: to use Bash." |
| Failed | "2:41 PM. Pi agent, in webapps, failed: Tests could not start." |
| Nothing else known | "2:41 PM. Agent in orca finished." |

It stays silent when the person stops an agent themselves. The status bar item mutes it and stops speech. Settings → Plugins → Voice Alerts turns each alert and each part of the sentence on or off, and sets the speech rate. Replies are typed, or spoken through Orca's voice dictation.

**Tell the person** that What reads part of the agent's messages aloud and writes them to the plugin log, and that they can turn it off with **Say what happened**.

To change voice, edit `PIPER_MODEL` in `src/speaker.ts`, then run `orca plugin dev reload . --json`.

## Troubleshooting

| Symptom | Cause and fix |
|---|---|
| Log has `Piper failed, using the system voice` and the voice sounds different | Piper or the voice is missing or broken. The log line says which. Repeat step 4 and check the paths. |
| Status bar shows **Voice failed** | Piper and the system voice both failed. Run step 4's check by hand. Mute and unmute to clear it. |
| No `say:` line after the fake events | Fired within 5 seconds of loading, or of changing any file in the plugin folder (including `git pull`), which restarts the worker. Wait 8 seconds and run the whole step 6 block again; it picks a new `paneKey` each run. |
| Too many alerts while running a fleet of agents | "Finished" fires for every agent turn, including short-lived workers. Turn off **Announce when an agent finishes** in Settings. |
| Alerts never include the agent type or What | The plugin cannot read Orca's status file, whose format is undocumented. The log says `no fresh details`. Check `~/.config/orca/agent-hooks/last-status.json` exists; on macOS the plugin assumes `~/Library/Application Support/orca/agent-hooks/last-status.json`, which is untested. |
| `say:` line and no errors, but no sound | Wrong output device or low volume. Check `wpctl status` on Linux, or Sound settings on macOS. |
| `orca plugin types` or `plugin create` fails with `ENOENT ... orca.d.ts` | Seen on 1.4.251 AppImage builds. It only affects type-checking; the tests and plugin still run. |
| Plugin missing after restarting Orca | Not tested. Run `orca plugin list`, and repeat the load in step 5 if it is gone. |
| Worker's `spd-say` hangs until a 5 minute timeout | Orca starts workers with a reduced environment. `speechEnv()` in `src/speaker.ts` already sets `XDG_RUNTIME_DIR`; check it is still there. |

## Remove it

```sh
orca plugin dev unload local.voice-alerts --json
rm -rf ~/.local/share/piper    # only if nothing else uses Piper
```
