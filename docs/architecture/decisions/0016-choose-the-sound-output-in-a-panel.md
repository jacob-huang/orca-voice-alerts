# 0016. Let the person choose the sound output from a list in a panel

## Status

Accepted, 2026-11-23. It replaces [0015](0015-choose-the-sound-output-by-name.md).

## Context

Release 0.5.0 had a text setting, **Sound output**, in which the person typed the name of an output or a part of it. The person asked for a list instead: a dropdown with the sound outputs of the machine, filled when it is opened. A text box needs the person to know the name, and a wrong name is found only when an alert plays on the wrong speakers.

Orca's Settings page cannot do this. A setting shows a list only from the values that the manifest names, and Orca refuses any other field in a setting. Thus the list is fixed at release time, and the outputs differ on each machine. (observed: Orca 1.4.272, its definition of a setting contribution, 2026-11-23)

A plugin can add a panel to Orca's right sidebar. A panel can show a list with values that the plugin's code gives at run time.

## Decision

- The plugin adds a panel, **Voice Alerts**, to the right sidebar. It has one list, **Sound output**, with System default and each output that the machine has now.
- The text setting is removed. The choice is kept in the plugin's own store, under the key `output`, with PipeWire's name and the readable name of the output.
- The worker lists the outputs and keeps the choice. The panel only draws, and asks the worker.
- Orca gives a panel no event for a list that opens. Thus the panel asks for the outputs when it starts, every 3 seconds while it is shown, and on Refresh.
- Only an output that the machine has now can be chosen. The worker takes its name from its own list.
- A chosen output that is away stays the choice, and the list shows it as not connected.
- Choosing an output says "Voice alerts play here" on it.
- The command **Voice Alerts: Use the next sound output** stays, and changes the same choice.
- What decision 0015 says about the player still applies: the target for `pw-play`, the system's output when the chosen one is away, and no choice on macOS or with the system voice.

## Consequences

- The person chooses from the real outputs of the machine, and cannot type a wrong name.
- The choice is not on the Settings page with the other choices. The person must know the panel. The README and the runbook say where it is.
- The plugin has a new icon in the right sidebar, and asks for one more access: its own store.
- A machine that set the text setting in 0.5.0 loses that choice, and plays on the system's output until the person chooses again.
- While the panel is shown, `pw-dump` runs every 3 seconds.
- A panel, a new access and a removed setting make each machine approve the update.

## Evidence

- (code: panel.tsx; protocol.ts; worker.ts start outputState chooseOutput targetOf; outputs.ts findOutput; orca-plugin.json panels capabilities)
- Tests in `src/panel.test.tsx`, `src/outputs.test.ts`, and the sound output and panel tests in `src/worker.test.ts`.
- (observed: Orca 1.4.272, 2026-11-23) `orca plugin check .` drew the panel in both scenarios of `src/panel.check.ts`, with the real worker and the real outputs of one Linux machine.
- The panel was not seen in Orca's window when this record was written.
