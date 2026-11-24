// The Voice Alerts panel in Orca's right sidebar: the list of this machine's sound outputs.
// Settings can show only a list that is fixed in the manifest, so the choice is made here.
// No build step: Orca strips the types and compiles the JSX when the panel loads.
import { atom, Button, Callout, plugin, read, Row, Select, set, Spinner, Stack, Text, type PanelContext } from 'orca'
import type { OutputState } from './protocol'

/** What the worker last reported. Null until it answers. */
const state = atom<OutputState | null>(null)
/** Why the worker could not be asked, in words for the person. */
const failure = atom<string | null>(null)

/** The value of the list entry for the system's output. An output's entry starts with OUTPUT. */
const SYSTEM = 'system'
const OUTPUT = 'output:'

/** How often the outputs are read again while the panel is shown, so the list is current when it is opened. */
const REFRESH_MS = 3_000

function show(next: OutputState): void {
  // The same answer draws nothing again: a new drawing would close a list that the person holds open.
  if (JSON.stringify(next) !== JSON.stringify(read(state))) set(state, next)
  if (read(failure) !== null) set(failure, null)
}

const failed = (error: unknown) => set(failure, `Voice Alerts did not answer: ${error instanceof Error ? error.message : String(error)}`)

async function refresh(): Promise<void> {
  await plugin.request('output.get').then(show, failed)
}

async function choose(value: string): Promise<void> {
  const name = value === SYSTEM ? null : value.slice(OUTPUT.length)
  await plugin.request('output.choose', { name }).then(show, failed)
}

async function test(): Promise<void> {
  await plugin.request('voice.test').catch(failed)
}

/** Runs once before the first drawing. What it pushes to `subscriptions` ends with the panel. */
export function setup(ctx: PanelContext): void {
  // The command that steps through the outputs changes the choice too.
  ctx.subscriptions.push(plugin.on('output.changed', show))
  void refresh()
  // Orca gives a panel no event for a list that opens. Thus the outputs are read again while the panel is shown.
  const timer = setInterval(() => {
    if (read(ctx.visible)) void refresh()
  }, REFRESH_MS)
  ctx.subscriptions.push({ dispose: () => clearInterval(timer) })
}

export default function Panel() {
  const current = read(state)
  const problem = read(failure)
  if (!current) {
    return problem ? <Callout tone="danger">{problem}</Callout> : <Spinner label="Reading the sound outputs" />
  }
  const { chosen, outputs, supported, note } = current
  const options = [
    { value: SYSTEM, label: 'System default' },
    ...outputs.map((output) => ({ value: OUTPUT + output.name, label: output.label })),
    // A chosen output that is away stays in the list, so the list shows what is chosen.
    ...(chosen && !outputs.some((output) => output.name === chosen.name)
      ? [{ value: OUTPUT + chosen.name, label: `${chosen.label} (not connected)`, disabled: true }]
      : [])
  ]
  return (
    <Stack gap="md">
      <Select label="Sound output" value={chosen ? OUTPUT + chosen.name : SYSTEM} options={options} disabled={!supported} onChange={choose} />
      {note ? <Callout tone="warning">{note}</Callout> : null}
      {problem ? <Callout tone="danger">{problem}</Callout> : null}
      <Text muted size="xs">
        The alerts play on this output. System default is the output that all other sound uses. The list shows the outputs that this machine has now.
      </Text>
      <Row gap="xs">
        <Button icon="refresh" variant="outline" onPress={refresh}>
          Refresh
        </Button>
        <Button icon="play" variant="ghost" onPress={test}>
          Say a test phrase
        </Button>
      </Row>
    </Stack>
  )
}
