// `orca plugin check` draws the panel once for each scenario, with the worker on a stand-in host.
// The worker still lists the real sound outputs of the machine that runs the check.
import { defineCheck } from 'orca/testing'

export default defineCheck({
  // Nothing chosen: the system's output.
  fresh: {},
  // A chosen output that no machine has, so the panel shows it as not connected.
  away: { storage: { output: { name: 'bluez_output.example', label: 'Headset' } } }
})
