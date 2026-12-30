# 0019. Install Piper and all voices

## Status

Accepted, 2026-12-29. It replaces two rules of [0018](0018-download-the-chosen-voice.md): that only the chosen voice is downloaded, and that nothing is done on a machine without Piper.

## Context

Installing a plugin brings only its code. A person who installed Voice Alerts got no Piper and no voice, and heard the system voice until they ran the runbook. The person asked that the install of the plugin bring both.

No install step was found that a plugin can use. The first code of a plugin that runs is its worker, which Orca starts at the first event or command.

## Decision

- When the worker finds no Piper, it installs `piper-tts` at one fixed version into `~/.local/share/piper/venv`, with a Python 3 of the machine.
- Each Python of the machine is tried in turn until one installs Piper, and each try makes the environment again. A very new Python can lack the packages: Homebrew's Python 3.15 had no `onnxruntime`. (observed: macOS 26.6.2, 2026-12-29)
- The environment is made without pip (`--without-pip`), because Debian and Ubuntu leave `ensurepip` out of Python. The plugin downloads pip 26.0.1, a release that runs on the Python 3.9 of macOS, checks its size and SHA-256, runs it, and deletes it.
- On Linux without `pw-play`, the status bar shows **Sound player missing** with the command that installs it. The plugin runs no command as root.
- pip installs ready-built packages only (`--only-binary=:all:`), so that no package runs a build script.
- A Piper that is on the machine is never replaced.
- Then the worker downloads each voice of the list that is absent, the chosen one first, one at a time.
- A new setting, **Install Piper**, is on by default. **Download missing voices** controls the voices, as before.
- With the system voice chosen, no Piper is installed and no voice is downloaded.
- A failed install is tried again 10 minutes later or more.

## Consequences

- One approval of the plugin is enough on a machine that has Python 3.
- The plugin now downloads and runs code from the Python package index. Piper has a fixed version. The packages that it needs, such as onnxruntime, do not, and no package has a fixed SHA-256, because both differ between Python versions and machines. This is weaker than the check of the voice files.
- All seven voices take 719 MB.
- A new setting makes each machine approve the update, so the person sees a prompt first.
- The plugin does not install Python. Without it, the status bar says why.
- The install starts at the first event after the plugin is approved, not inside Orca's install.

## Evidence

- (code: install.ts installPiper; worker.ts start fetchMissing nextVoice activate; orca-plugin.json installPiper downloadVoices)
- Tests in `src/install.test.ts` and `src/worker.test.ts`.
- (observed: macOS on Apple silicon, Python 3.9.6, 2026-12-29) `installPiper` installed Piper into an empty folder, and that Piper made a sound file with the Mei model.
- (observed: Orca 1.4.327 in a VM with Ubuntu 24.04 on ARM, Python 3.12.3, 2026-12-29) Without `python3-venv`, the install failed, and the log said that the package is not installed. With it, a development copy installed Piper in 5 seconds and downloaded all seven voices in 8 seconds. The status bar showed **Piper installing**, then **Voice on**. A Completed alert made a sound file with Ryan.
- The VM had no sound device, so nobody heard it. Not run from a catalog install, or on Linux x86-64.
- (observed: Orca 1.4.327 in a VM with macOS 26.6.2 on Apple silicon, 2026-12-29) With Homebrew's Python 3.15.2 and the system's 3.9.6, a development copy installed Piper with 3.9.6 and downloaded all seven voices. A Completed alert ran Piper and `afplay` with no failure. With the developer tools and Homebrew moved away, the log said that Python 3 is not installed.
- (observed: the same VM image with no `python3-venv`, `pw-play` or `spd-say`, 2026-12-29) With pip from its checked file, a development copy installed Piper and downloaded all seven voices, and the status bar showed **Sound player missing**. After `sudo apt install pipewire-bin` and a restart of the VM, a Completed alert played to PipeWire's dummy output, and a recording of that output had sound.
- (observed: a new VM with macOS 26.6.2 on Apple silicon, 2026-12-29) With pip from its checked file, Python 3.9.6 installed Piper. Two of seven voice downloads stopped with no data for 60 seconds, and both arrived at the first alert after the 10-minute wait. The audio of this VM did not work, also for a system sound outside the plugin, so no playback was checked there.
