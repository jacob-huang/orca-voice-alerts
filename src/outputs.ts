// Finds the sound outputs of this machine, so that a person can choose where the alerts play.
// The choice is made in the plugin's panel, which shows these outputs in a list.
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

/**
 * The output that was chosen, among the outputs that the machine has now. Null when it is away, as a headset
 * that is turned off. PipeWire's name is tried first. The readable name is the second try, because PipeWire
 * can give a device another name when its mode changes.
 */
export function findOutput(outputs: Output[], chosen: Output): Output | null {
  return outputs.find((output) => output.name === chosen.name) ?? outputs.find((output) => output.label === chosen.label) ?? null
}

/**
 * The output after the chosen one, to step through the choices one at a time.
 * Null is the system's output: it comes after the last output, and before the first.
 */
export function nextOutput(outputs: Output[], chosen: Output | null): Output | null {
  const current = chosen && findOutput(outputs, chosen)
  if (!current) return outputs[0] ?? null
  return outputs[outputs.indexOf(current) + 1] ?? null
}

/** A stored choice, if it has the right form. Anything else counts as no choice. */
export function asOutput(value: unknown): Output | null {
  if (!value || typeof value !== 'object') return null
  const { name, label } = value as { name?: unknown; label?: unknown }
  if (typeof name !== 'string' || !name) return null
  return { name, label: typeof label === 'string' && label ? label : name }
}
