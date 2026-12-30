# Testing

Level 3, technical. This page tells what each test file covers, and where tests put in fakes.

For the commands that run the tests, see [README.md, Develop](../../../README.md#develop).

## Test files

| Test file | Module | What it covers |
|---|---|---|
| `src/alerts.test.ts` | `alerts.ts` | Phases, outcomes, the main agent rule and partly done. Repeated states, the settle delay, the grace period and the first-seen rule. Separate panes, disabled kinds, `dispose` and `nameFromId`. |
| `src/describe.test.ts` | `describe.ts` | The full sentence, the event time, each setting, freshness, retries, no details, silent stops, questions, approval, remembered titles, the agent list, dispatched tasks, partly done, the agent's record, repeated messages, other machines. |
| `src/details.test.ts` | `details.ts` | The NUL key, payload as object or text, tool output and questions. Bad files and paths. Database before JSON, JSON fallback, and unreadable or changed databases. |
| `src/message.test.ts` | `message.ts` | The sentence format, partly done, verbs, host names, the computer alias, titles, dispatched task titles, agent labels, the first sentence, long sentences, paths, links, code, secrets, the clock. |
| `src/speaker.test.ts` | `speaker.ts` | Queue order, a full queue, stop, errors, the Piper rate, the volume scales, fallback, no fallback after cancel, the chosen system voice, the model of each voice, a voice that is missing or half downloaded, and the voice list in the manifest. |
| `src/platform.test.ts` | `speaker.ts` | Players and backup voices for each platform. Piper with a real file, and missing programs. `say` arguments and rate. The volume option of each player and backup voice. The model file that Piper gets. The target option for the chosen sound output. The cleanup of sound files. |
| `src/worker.test.ts` | `worker.ts` | Mute and unmute, the test command, the rate and volume settings, one real event through the full worker, the agent's row in Orca's agent list, partly done then completed, the setting for other machines, the computer alias, the Voice missing warning, the download of a chosen voice with its states in the status bar, a failed download and its next try, the setting that turns the download off, a new choice of voice in Settings, a status bar update that fails, the chosen sound output, an output that is away, the next-output command, and the requests of the panel. |
| `src/install.test.ts` | `install.ts` | The programs that are run, a Piper that is there, no Python and a failed pip. |
| `src/download.test.ts` | `download.ts` | A source for each voice of the list, at a fixed revision. A file that is kept only with the checked size and SHA-256. A file that is too big. A server error, a stop and a connection with no data. Files that are there and are not replaced. A machine without Piper. The cleanup of part files. |
| `src/outputs.test.ts` | `outputs.ts` | The outputs in a `pw-dump` listing, a listing that makes no sense, finding the chosen output by PipeWire's name or the readable name, the step to the next output, the form of a stored choice, and a `pw-dump` that fails. |
| `src/panel.test.tsx` | `panel.tsx` | The list with System default and each output, a choice that goes to the worker, Refresh, the reading while the panel is shown and not while it is hidden, an output that is away, a change from the command, a platform with no choice, and a worker that does not answer. |
| `src/transcript.test.ts` | `transcript.ts` | The message that ended the turn, a turn that still runs, records to pass over, tool input and output, finding the transcript, the subagent count, and long transcripts. |
| `scripts/test_release.py` | `scripts/release.py` | Remote URLs, catalog merge rules, version compare. |

## Where tests put in fakes

The design passes every outside dependency in as a value. Tests replace these values. (code: worker.ts start; describe.ts DescribeDeps; alerts.ts AlertsDeps)

| Point | Real value | What a test gives |
|---|---|---|
| `start(orca, runner, options)` | Orca's worker API, the real voices | A fake Orca object, and a runner that records phrases |
| `StartOptions.readDetails` | `readDetails` from `details.ts` | A function that returns fixed details |
| `StartOptions.graceMs`, `settleMs`, `retryMs` | 5000, 1500 and 700 ms | Short times, so tests run fast |
| `AlertsDeps.now` | `Date.now` | A clock that the test controls |
| `SpeechRunner` | Piper, `say`, `spd-say` | An object that records calls and ends them on demand |
| `ReadOptions.db`, `ReadOptions.json` | Orca's store paths | Paths to test files |
| `createPiper(player, bin, model)` | Real program paths | Small scripts that act like Piper and a player |
| `StartOptions.outputs` | `listOutputs` from `outputs.ts` on Linux, else `null` | A function that returns fixed outputs, or `null` for a platform with no choice |
| `listOutputs(bin)` | `pw-dump` | A small script that prints a fixed listing, or fails |
| `mount(panel, { host })` | Orca, and the worker behind `plugin.request` | A fake host whose `requests` answer as the worker does |
| `mockHost({ storage })` | The plugin's own store | A store that starts with a chosen output |
| `removeStaleWavs(dir, now)` | The temporary folder, the clock | A test folder and a fixed time |
| `StartOptions.download` | Absent in `start`. `activate` gives `createDownloader` with the real folders. | A function that the test ends with success or with an error |
| `StartOptions.downloadRetryMs` | 10 minutes | A short time |
| `DownloadOptions.fetch` | The `fetch` of Node.js | A function that serves files from memory, fails, or sends no more data |
| `DownloadOptions.sources` | `VOICE_SOURCES` | A source with two small files |
| `removeStaleParts(dir, now)` | The voices folder, the clock | A test folder and a fixed time |

## Rules for new tests

- Test the pure modules with plain data. They need no fakes of Orca.
- Do not call a real voice in `speaker.test.ts`. Use a fake `SpeechRunner`.
- Put tests for platform paths and real processes in `platform.test.ts`.
- When Orca changes its store, add a test with the new layout to `details.test.ts`. Keep the tests for the old layouts.
- Test the panel with `mount` from `orca/testing`, and give it the worker's answers as `requests`. `orca plugin check .` draws the panel once for each scenario in `src/panel.check.ts`, with the real worker.
- A test must not depend on the speakers. Agents run the tests, and they cannot hear.
- A test must not use the network. `start` downloads nothing unless a test gives it a `download` function.

Next: [Decision records](../decisions/README.md)
