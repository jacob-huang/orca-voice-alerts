# Privacy and safety

Level 2, logical system. This page tells what the plugin reads, speaks, writes and sends, and the safeguards on agent text and on downloads.

These are safeguards, not a guarantee. The plugin can still speak something sensitive. (see README.md, Voice Alerts)

## What the plugin reads

| Source | Data | Access |
|---|---|---|
| Status events | Pane key, terminal id, session id, state, outcome, title, workspace ids, time | Capability `agent:read` |
| Agent list | For each agent of one workspace: terminal, title, type, state, session and dispatched task | Capability `agent:read` |
| Workspace list | Workspace ids, names and host ids | Capability `workspace:read` |
| Plugin settings | The values of its own settings | Capability `settings:own` |
| The plugin's own store | The chosen sound output: PipeWire's name of it, and its readable name | Capability `storage:own` |
| The sound outputs of this machine | PipeWire's name and the readable name of each output | The program `pw-dump`, as the person's user account |
| Orca's status store | Each pane's details, including the last message, the question and the transcript path | Direct file read, as the person's user account |
| The Claude agent's transcript | The last 1 MB of the session's transcript. The plugin keeps only the text of the message that ended the turn. | Direct file read, as the person's user account |
| The Claude agent's subagent files | The `finished` mark of each subagent of the session | Direct file read, as the person's user account |
| This machine | Its host name, or the alias that the person typed | Node.js `os.hostname`, the `computerAlias` setting |

The plugin reads the status store and Claude's files directly from disk. No capability covers these reads. It works because a [trusted worker](../glossary.md#trusted-worker) runs with the person's own access. (code: details.ts readDetails; orca-plugin.json execution)

The plugin opens the database read-only. It never writes to Orca's files or to Claude's files. (code: details.ts readDbEntry; transcript.ts)

A transcript holds the full conversation, with tool input and tool output. The plugin reads only its end, and takes only text parts of the main agent's last message. See [Claude transcript](../3-technical/08-claude-transcript.md).

## What the plugin speaks

Only the sentence. The What part can hold part of an agent's message or question. The person can turn off What with the **Say what happened** setting. The Task part can hold the title of a dispatched task or of the pane. The person can turn off Task with the **Say the agent's title** setting.

## What the plugin writes

| Where | What | Notes |
|---|---|---|
| The plugin log | Each status event: pane key, state, outcome, workspace id and title | The workspace id includes the folder path. |
| The plugin log | Each spoken sentence, after `say:` | Includes What when it is on. |
| The plugin log | Errors | Some error texts can include file paths. |
| A temporary folder | One sound file for each Piper sentence | Removed when the sentence ends. |
| The voices folder, `~/.local/share/piper/voices` | The two files of a voice that the plugin downloaded | During the download, a hidden part file. It is removed when the download ends. |

## What the plugin sends over the network

The plugin uses the network for two things: the install of Piper from the Python package index, and the download of voices, when the machine lacks them. The install also downloads pip from `files.pythonhosted.org`, and checks its size and SHA-256. See decision [0019](../decisions/0019-install-piper-and-the-voices.md). (code: download.ts downloadFile; worker.ts start fetchMissing)

| To | What | Notes |
|---|---|---|
| `huggingface.co`, and the file servers that it redirects to | A request for each missing file of the chosen voice | The request holds the address of the file. The plugin adds no header and no cookie. |

- **No text and no sound is sent.** No sentence, no agent message, no name of a workspace or a machine.
- **The servers see the machine's network address, and the voice.** Every download on the internet shows this much.
- **The person can turn it off,** with the **Install Piper** and **Download missing voices** settings. With both off, the plugin makes no request at all.
- **Nothing is sent on a machine that has the chosen voice,** or that has the system voice as its choice.

## Safeguards on agent text

Text from agents can hold commands, paths, links and secrets. The plugin applies these safeguards before it speaks. (code: message.ts; describe.ts describe; details.ts pickEntry)

| Safeguard | Effect | Code |
|---|---|---|
| Tool input is never read | For a tool approval, only the tool name is spoken | `describe.ts describe` |
| Tool output is not a message | Text that is tool output does not become What | `details.ts pickEntry` |
| Only the message that ended the turn | From a transcript, only text parts of the main agent's last message become What. Thinking, tool input, tool output and subagent records never do. | `transcript.ts lastMessageIn` |
| Subagents are counted, not named | Only the `finished` mark of a subagent is read. What it was asked to do is tool input, and is never read. | `transcript.ts runningSubAgents` |
| Session ids | A session id becomes part of a file path only if it has the form of a Claude session id | `transcript.ts findTranscript` |
| Host names | Only the first label of a plain host name is spoken | `message.ts hostLabel` |
| Computer alias | Only letters, digits, spaces, hyphens and apostrophes are spoken, to a maximum of 40 characters | `message.ts aliasLabel` |
| Secret check | A run of 32 or more key-like characters drops What, or the title of a dispatched task | `message.ts looksSecret` |
| Dispatched task titles | The title is cleaned like What, and then cut to 6 words like a pane title | `message.ts cleanTask` |
| Links | Each Markdown link becomes its text. Each bare web address becomes the words "a link". | `message.ts speakable` |
| Paths | Each path becomes its last name only | `message.ts speakable` |
| Code blocks | Code blocks are not spoken | `message.ts speakable` |
| First sentence only | What from a message is one useful sentence | `message.ts firstSentence` |
| Unknown agent types | Only a plain word is spoken as the agent type | `message.ts agentLabel` |

## Safeguards on processes

| Safeguard | Effect | Code |
|---|---|---|
| No shell | Each voice starts as a program with a list of arguments. Text cannot run as a command. | `speaker.ts` |
| Text on stdin | Piper gets the sentence on its input, not as an argument. | `speaker.ts createPiper` |
| No text as a flag | Each sentence starts with the time or a word, so it cannot start with `-`. | `speaker.ts spdSay`; `message.ts compose` |
| Time limit | Each process stops after 5 minutes. | `speaker.ts SPEAK_TIMEOUT_MS` |
| No telemetry from Piper | Piper starts with `ORT_DISABLE_TELEMETRY=1`. Without it, onnxruntime (1.31.1 and 1.32.0 seen) queues a Microsoft telemetry event on each run, with a device id, the program's path, the CPU and the OS. | `speaker.ts piperEnv` |

## Safeguards on downloads

| Safeguard | Effect | Code |
|---|---|---|
| Fixed sources | Each model has its address in the code, at one fixed revision of its repository. No setting and no agent text becomes part of an address. | `download.ts VOICE_SOURCES filesOf` |
| Checked files | The code has the size and the SHA-256 of each file. A file that differs is deleted, also when a redirect led to another server. | `download.ts downloadFile` |
| Size limit | A download stops when it gets more bytes than the checked size. A wrong source cannot fill the disk. | `download.ts downloadFile` |
| Whole files only | The data goes to a part file with a random name. The file gets the voice's name only after the checks. | `download.ts downloadFile` |
| No replacement | A file that is on the machine is never downloaded again, and never written over. | `download.ts downloadVoice` |
| Only into the voices folder | The file name comes from the model name in the code, never from the server. | `download.ts filesOf` |
| Time limit | A download with no data for 60 seconds stops. | `download.ts STALL_MS` |
| Only with Piper | A machine without Piper downloads no voice. | `download.ts createDownloader` |

## Known gaps

- The secret check finds long key-like strings only. A short password in a message can still be spoken.
- The pane title, the workspace name, the host name and the computer alias are spoken without a secret check.
- A subagent that died without a `finished` mark is still counted as running.
- The log keeps the spoken sentences. Other people with access to the log can read them.
- The checks show that a voice file is the one that was heard for the release. They do not show that its maker is honest. Piper loads the model with onnxruntime.

For the reasons, see the decision records [0008](../decisions/0008-never-read-tool-input.md) and [0018](../decisions/0018-download-the-chosen-voice.md).

Next: [Level 3, modules](../3-technical/01-modules.md)
