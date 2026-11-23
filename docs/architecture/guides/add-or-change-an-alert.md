# Guide: add or change an alert

For feature developers. This guide has three procedures: add a sentence part, add an alert kind, and change the words of a sentence.

Read first: [Building blocks](../2-logical/01-building-blocks.md), [Alert state machine](../2-logical/03-alert-state-machine.md), and decisions [0011](../decisions/0011-short-labelled-sentences.md) and [0008](../decisions/0008-never-read-tool-input.md).

## Before you start

1. Disable the installed copy while you develop, or each alert plays twice. (see README.md, Develop)
2. Load your folder with `orca plugin dev watch .`.
3. Run `orca plugin test .` and make sure that all tests pass.

## Add a sentence part

A sentence part is one more piece of the sentence, such as a new fact about the agent.

1. Find where the data comes from: the status event, the status store, Orca's agent list, or a new Orca call.
2. If it comes from the status store, add a field to `AgentDetails` and fill it in `pickEntry`, in `src/details.ts`.
3. Add a test for the new field to `src/details.test.ts`. Use both payload forms, object and JSON text.
4. If it comes from a new Orca call, check if the call needs a new capability. A new capability makes every machine wait for approval. See [Release and update](../3-technical/06-release-and-update.md).
5. Add the part to `SpokenParts`, and put it in the sentence in `compose`, in `src/message.ts`.
6. Keep the fixed form. Put the new part where the sentence stays correct when the part is empty.
7. If the part holds agent text, clean it in `src/message.ts`. Use the private `speakable` and `looksSecret`, as `speakableQuestion` does.
8. Add tests to `src/message.test.ts` for the part when it is present, and when it is empty.
9. Add a setting such as `speakX` to `contributes.settings` in `orca-plugin.json`, with the default `true`. A new setting makes every machine approve the update. See [Settings](../3-technical/05-settings.md#rules-for-a-new-setting).
10. Add the setting to `SpokenSettings` in `src/describe.ts`, and read it in the `settings` function in `src/worker.ts`.
11. Fill in the part in `describe`, in `src/describe.ts`. Use only fresh details if the part can change from turn to turn.
12. Add a test to `src/describe.test.ts` that turns the setting off and checks that the part is gone.
13. Run `orca plugin test .`.
14. Check the result in Orca: see [Check in Orca](#check-in-orca).

## Add an alert kind

An alert kind is a new type of event to speak, in addition to needs input, finished and failed.

1. Add the kind to `AlertKind` in `src/alerts.ts`.
2. Map the state and outcome that cause it in `phaseOf`. Keep the main agent rule.
3. Add tests to `src/alerts.test.ts`: the kind starts an alert, and a repeated state speaks once.
4. Add its How words to `VERBS` in `src/message.ts`.
5. Decide which What the kind uses, in `describe` in `src/describe.ts`.
6. Add a setting with the same key as the kind to `orca-plugin.json`. The worker reads `settings[kind]`, so the key must match. (code: worker.ts start enabled)
7. Add tests for the sentence to `src/describe.test.ts` and `src/message.test.ts`.
8. Run `orca plugin test .`, then check in Orca.

## Change the words of a sentence

1. Change `VERBS` or `compose` in `src/message.ts`.
2. Change the expected sentences in `src/message.test.ts`, `src/describe.test.ts` and `src/worker.test.ts`.
3. Run `orca plugin test .`.
4. Change the examples in the table in [RUNBOOK.md, Using it](../../../RUNBOOK.md#using-it).
5. Change the example in `README.md`, and the sentence table in [Purpose and scope](../1-conceptual/01-purpose-and-scope.md).

## Check in Orca

1. Wait 6 seconds after Orca loads or reloads the folder, because of the grace period.
2. Send two test events to the dev copy with `orca plugin dev emit . agent.status.changed --data '<event JSON>'`. Send `working` first, then the target state, with the same `paneKey`.
3. Use a new `paneKey` for each try. A pane that the plugin first sees as finished or failed gets no alert.
4. Wait about 4 seconds, for the settle delay and the detail reads.
5. Read the last `say:` line in `orca plugin logs local.voice-alerts`.
6. Listen to the sentence. A test passes in code, but only a person can hear it.

## Rules to keep

- Never speak tool input.
- Never read What from details that are not fresh.
- Keep each part optional. The alert must still play if the part is missing.
- Update the [architecture documents](../README.md#keep-these-documents-current) in the same commit.

To publish the change, make a release. (see README.md, Release)
