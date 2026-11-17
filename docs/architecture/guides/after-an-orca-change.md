# Guide: after an Orca change

For maintainers. Orca can change its status store, its events, or its plugin API in any release. This guide tells what to do.

Read first: [Status store](../3-technical/03-status-store.md), [Orca integration](../3-technical/02-orca-integration.md), and decision [0006](../decisions/0006-read-the-status-store-defensively.md).

## 1. Find what changed

1. Run `orca --version`, and write down the version.
2. Run the check in [RUNBOOK.md, After upgrading Orca](../../../RUNBOOK.md#after-upgrading-orca).
3. Let a real agent in a terminal finish a turn. Then read the last lines of `orca plugin logs jacob-huang.voice-alerts`.
4. Compare the log with this table. Some lines are expected, and need no fix. (see RUNBOOK.md, After upgrading Orca)

| What you see | Likely change | Go to |
|---|---|---|
| The runbook check prints `FAIL` | The status store | [2](#2-the-status-store-changed) |
| `could not read Orca's status database` | The status store | [2](#2-the-status-store-changed) |
| `no fresh details ... file has <state>` | Nothing: this is expected on Orca 1.4.261, which saves the store in batches | No action |
| `no fresh details` with no `file has` part, for every terminal agent | The status store has no row for the pane | [2](#2-the-status-store-changed) |
| No `status` lines in the log | The status event | [3](#3-the-status-event-changed) |
| `status` lines, but phases are wrong | The status event | [3](#3-the-status-event-changed) |
| The plugin does not load, or a host call fails | The plugin API | [4](#4-the-plugin-api-changed) |
| A voice hangs, or cannot find a program | The worker environment | [5](#5-the-worker-environment-changed) |

## 2. The status store changed

1. Look at the new layout. Print field names and counts only, never message text, as the runbook check does.
2. Add a reader for the new layout to `src/details.ts`. Keep the readers for the old layouts, because older Orca versions are still in use.
3. Return the same `AgentDetails` shape from the new reader.
4. Add tests with the new layout to `src/details.test.ts`. Keep the tests for the old layouts.
5. Change the check in `RUNBOOK.md`, After upgrading Orca, so that it knows the new layout.
6. Update [Status store](../3-technical/03-status-store.md). Label each new fact with the Orca version and the date.

## 3. The status event changed

1. Compare the fields in the log with `AgentStatusEvent` in `src/alerts.ts`.
2. If a state or an outcome has a new name, change `phaseOf` in `src/alerts.ts`.
3. If the event now gives the last message or the question, consider using it for What. This can bring back What on new Orca versions. (see RUNBOOK.md, After upgrading Orca)
4. Add tests to `src/alerts.test.ts` and `src/describe.test.ts`.
5. Update [Data flow](../2-logical/02-data-flow.md) and [Orca integration](../3-technical/02-orca-integration.md).

## 4. The plugin API changed

1. Run `orca plugin validate . --json`, and read each error.
2. Run `orca plugin types` to get the new typings into `.orca/`.
3. Compare the host calls in `src/worker.ts` with the new API.
4. If the change needs new access in `orca-plugin.json`, every machine must approve again. Tell the people who use the plugin.
5. Update [Orca integration](../3-technical/02-orca-integration.md).

## 5. The worker environment changed

1. Read the error in the log, for example a program that is not found.
2. Check `speechEnv` and the absolute paths in `runnersFor`, in `src/speaker.ts`.
3. Add a test to `src/platform.test.ts` if you change a path.

## After each fix

1. Run `orca plugin test .`.
2. Load the folder, and listen to a real alert.
3. Make a release. (see README.md, Release)
4. Update the "Known limits" in [Status store](../3-technical/03-status-store.md), and the limits in `README.md`.
