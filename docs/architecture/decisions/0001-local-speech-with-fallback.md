# 0001. Speak on the machine with Piper, and fall back to the system voice

## Status

Recorded after the fact.

## Context

The person must hear each alert. A voice can fail: Piper or its model can be missing, or the player can fail. The plugin must also keep data on the machine.

## Decision

- The primary voice is Piper with the Ryan model. Since decision [0014](0014-choose-the-voice-from-a-list.md), the person can choose a different voice. Piper runs on the machine and writes a sound file. A local player plays it.
- The backup voice is the system voice: `spd-say` on Linux and `say` on macOS.
- If the primary voice fails, the backup voice speaks the same sentence. A broken voice must not silence an alert.
- If the person stopped the speech, the backup voice does not speak.
- The reason to choose Piper, and not the system voice, as the primary voice: reason not recorded.

## Consequences

- Alerts play even when Piper is not installed. The voice then sounds different.
- The install downloads about 300 MB, which includes two optional voices. (see RUNBOOK.md, Runbook: install Voice Alerts on another machine; see RUNBOOK.md, 4. Install Piper and the voices)
- Each platform needs a player and a backup voice. See [Add a platform](../guides/add-a-platform.md).
- No speech service on the network is used. Thus no data leaves the machine for speech. Since decision [0018](0018-download-the-chosen-voice.md), the plugin uses the network to download the files of a chosen voice, and for nothing else.

## Evidence

- (code: speaker.ts withFallback), with the comment "so a broken voice cannot silence an alert".
- (code: speaker.ts runnersFor createPiper createMacSay spdSay)
- Commit `48ae20a`, 2026-11-06: "using Piper with a spd-say fallback".
- Commit `b649734`, 2026-11-06: "Piper now plays through afplay on macOS and falls back to say".
