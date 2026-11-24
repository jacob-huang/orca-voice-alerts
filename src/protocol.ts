// What the panel and the worker say to each other, declared once: src/panel.tsx and src/worker.ts both read it.
import type { Output } from './outputs'

/** Where the alerts play, and where they could. The panel draws this, and the worker makes it. */
export type OutputState = {
  /** False where the player cannot choose an output, as on macOS. The alerts then play on the system's output. */
  supported: boolean
  /** The sound outputs that the machine has now. */
  outputs: Output[]
  /** The chosen output. Null is the system's output. */
  chosen: Output | null
  /** Why the alerts do not play on the chosen output now, in words for the person. Null when they do. */
  note: string | null
}

declare module 'orca' {
  interface PluginRequests {
    /** Reads the outputs of the machine again, with the choice. */
    'output.get': { output: OutputState }
    /** Chooses an output by PipeWire's name, or the system's output with null, and speaks on it. */
    'output.choose': { input: { name: string | null }; output: OutputState }
    /** Says the test phrase. */
    'voice.test': { output: { ok: true } }
  }
  interface PluginPanelEvents {
    /** Posted to each open panel when the choice changed. */
    'output.changed': OutputState
  }
}
