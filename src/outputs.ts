// Finds the sound outputs of this machine, so that a person can choose where the alerts play.
// PipeWire only: it is what the Linux player, pw-play, talks to.
import { execFile } from 'node:child_process'
import { speechEnv } from './speaker'

export type Output = {
  /** PipeWire's name of the output, which the player takes as its target. It stays the same between restarts. */
  name: string
  /** The name a person reads, as the system's sound settings show it. */
  label: string
}

/** PipeWire makes this output when the machine has none. Sound that goes there is heard nowhere. */
const DUMMY_OUTPUT = 'auto_null'

const LIST_TIMEOUT_MS = 5_000
// A machine with many devices prints more than the 1 MB that execFile keeps by default.
const LIST_MAX_BYTES = 64 * 1024 * 1024

type Dumped = { type?: unknown; info?: { props?: Record<string, unknown> } }

/** The outputs in what `pw-dump` prints. Anything else in it, and a dump that makes no sense, gives no outputs. */
export function parseOutputs(json: string): Output[] {
  let dumped: unknown
  try {
    dumped = JSON.parse(json)
  } catch {
    return []
  }
  if (!Array.isArray(dumped)) return []
  const outputs: Output[] = []
  for (const object of dumped as Dumped[]) {
    const props = object?.info?.props
    if (object?.type !== 'PipeWire:Interface:Node' || !props || props['media.class'] !== 'Audio/Sink') continue
    const name = props['node.name']
    if (typeof name !== 'string' || !name || name === DUMMY_OUTPUT) continue
    const description = props['node.description']
    outputs.push({ name, label: typeof description === 'string' && description.trim() ? description.trim() : name })
  }
  return outputs
}

/** The sound outputs that this machine has now. It rejects when PipeWire cannot be asked. */
export function listOutputs(bin = 'pw-dump'): Promise<Output[]> {
  return new Promise((resolve, reject) => {
    execFile(bin, [], { timeout: LIST_TIMEOUT_MS, maxBuffer: LIST_MAX_BYTES, env: speechEnv() }, (error: Error | null, stdout: string) =>
      error ? reject(error) : resolve(parseOutputs(stdout))
    )
  })
}

const plain = (text: string) => text.trim().toLowerCase()

/**
 * The output that a person means by what they typed: its whole name first, then a part of it.
 * Null when no output matches, as when a headset is turned off.
 */
export function findOutput(outputs: Output[], wanted: string): Output | null {
  const text = plain(wanted)
  if (!text) return null
  return (
    outputs.find((output) => plain(output.label) === text || plain(output.name) === text) ??
    outputs.find((output) => plain(output.label).includes(text) || plain(output.name).includes(text)) ??
    null
  )
}

/** What to keep in the setting for an output: the name a person reads, unless two outputs share it. */
export function settingFor(output: Output, outputs: Output[]): string {
  const same = outputs.filter((other) => plain(other.label) === plain(output.label))
  // The found output must be this one, or the next choice would start from the wrong place.
  return same.length === 1 && findOutput(outputs, output.label) === output ? output.label : output.name
}

/**
 * The output after the chosen one, to step through the choices one at a time.
 * Null is the system's output: it comes after the last output, and before the first.
 */
export function nextOutput(outputs: Output[], wanted: string): Output | null {
  const current = findOutput(outputs, wanted)
  if (!current) return outputs[0] ?? null
  return outputs[outputs.indexOf(current) + 1] ?? null
}
