# 0007. Speak one phrase at a time, and drop the oldest when the queue is full

## Status

Recorded after the fact.

## Context

Many agents can stop at almost the same time. If two sentences play together, the person understands neither. With speech-dispatcher, a new message can also cut off the last one.

## Decision

- The plugin keeps its own queue, and speaks one sentence at a time, in order.
- At most 4 sentences wait. A new sentence then drops the oldest waiting sentence.
- Mute stops the sentence that plays, and clears the queue.
- Each process has a time limit of 5 minutes. This protects against a process that does not end, but it does not cut a long sentence short.

## Consequences

- Each sentence is complete and clear.
- During a burst of alerts, the person can lose the oldest. The newest news is kept.
- A long sentence delays the sentences after it.

## Evidence

- (code: speaker.ts), with the comment "speech-dispatcher would otherwise let a new message cut off the last".
- (code: speaker.ts createSpeaker), with the comment "Stale news is worse than missed news: when alerts pile up, keep the latest."
- (code: speaker.ts SPEAK_TIMEOUT_MS), with the comment "nothing cuts a long message short".
- Tests "speaks one at a time, in order, at the set rate" and "a full queue drops the oldest waiting phrase" in `src/speaker.test.ts`.
- Commit `48ae20a`, 2026-11-06.
- Commit `d6e484a`, 2026-11-06: "Raise the per-phrase timeout to 5 minutes so a long sentence is not killed and replayed in the backup voice."
