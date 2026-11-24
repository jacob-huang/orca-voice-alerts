import { assert, mockHost, mount, test } from 'orca/testing'
import * as panel from './panel'
import type { OutputState } from './protocol'

const DELL = { name: 'alsa_output.usb-Dell', label: 'Dell Speakerphone' }
const HDMI = { name: 'alsa_output.hdmi', label: 'Screen (HDMI)' }
const HEADSET = { name: 'bluez_output.1', label: 'Headset' }
const LIST = { label: 'Sound output' }

/** Stands in for src/worker.ts: what each plugin.request answers. */
function workerWith(first: OutputState) {
  const worker = { state: first, asked: 0, chose: [] as (string | null)[], tested: 0 }
  const host = mockHost({
    requests: {
      'output.get': () => {
        worker.asked += 1
        return worker.state
      },
      'output.choose': ({ name }: { name: string | null }) => {
        worker.chose.push(name)
        worker.state = { ...worker.state, chosen: worker.state.outputs.find((output) => output.name === name) ?? null }
        return worker.state
      },
      'voice.test': () => {
        worker.tested += 1
        return { ok: true }
      }
    }
  })
  return { worker, host }
}

const labels = (view: Awaited<ReturnType<typeof mount>>) => JSON.stringify(view.tree())

test('the list shows System default and each output of the machine, and choosing one tells the worker', async () => {
  const { worker, host } = workerWith({ supported: true, outputs: [DELL, HDMI], chosen: null, note: null })
  const view = await mount(panel, { host })
  assert.equal(view.valueOf(LIST), 'system')
  for (const label of ['System default', 'Dell Speakerphone', 'Screen (HDMI)']) assert.ok(labels(view).includes(label), label)

  await view.select(LIST, 'output:alsa_output.hdmi')
  assert.deepEqual(worker.chose, ['alsa_output.hdmi'])
  assert.equal(view.valueOf(LIST), 'output:alsa_output.hdmi')

  await view.select(LIST, 'system')
  assert.deepEqual(worker.chose, ['alsa_output.hdmi', null])
  assert.equal(view.valueOf(LIST), 'system')
  assert.deepEqual(view.errors, [])
  assert.deepEqual(view.refusals, [])
  await view.unmount()
})

test('Refresh reads the outputs again, and a new output joins the list', async () => {
  const { worker, host } = workerWith({ supported: true, outputs: [DELL], chosen: null, note: null })
  const view = await mount(panel, { host })
  assert.equal(labels(view).includes('Headset'), false)
  worker.state = { ...worker.state, outputs: [DELL, HEADSET] }
  await view.press({ text: 'Refresh' })
  assert.ok(labels(view).includes('Headset'))
  assert.ok(worker.asked >= 2)
  await view.unmount()
})

test('while the panel is shown, the outputs are read again without a press; hidden, they are not', async () => {
  const { worker, host } = workerWith({ supported: true, outputs: [DELL], chosen: null, note: null })
  const view = await mount(panel, { host })
  const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))
  worker.state = { ...worker.state, outputs: [DELL, HEADSET] }
  await wait(3300)
  await view.settled()
  assert.ok(labels(view).includes('Headset'))

  await view.setVisible(false)
  const asked = worker.asked
  await wait(3300)
  assert.equal(worker.asked, asked)

  await view.unmount()
})

test('a chosen output that is away stays in the list, with the reason', async () => {
  const note = "Headset is not connected now, so the alerts play on the system's sound output."
  const { host } = workerWith({ supported: true, outputs: [DELL], chosen: HEADSET, note })
  const view = await mount(panel, { host })
  assert.equal(view.valueOf(LIST), 'output:bluez_output.1')
  assert.ok(labels(view).includes('Headset (not connected)'))
  assert.ok(labels(view).includes(note))
  await view.unmount()
})

test('the command that steps through the outputs changes the list too', async () => {
  const { host } = workerWith({ supported: true, outputs: [DELL, HDMI], chosen: null, note: null })
  const view = await mount(panel, { host })
  await view.post('output.changed', { supported: true, outputs: [DELL, HDMI], chosen: DELL, note: null })
  assert.equal(view.valueOf(LIST), 'output:alsa_output.usb-Dell')
  await view.unmount()
})

test('where no output can be chosen, the list is off and says why; the test phrase still works', async () => {
  const note = "Voice Alerts can choose a sound output on Linux only. On this machine the alerts play on the system's sound output."
  const { worker, host } = workerWith({ supported: false, outputs: [], chosen: null, note })
  const view = await mount(panel, { host })
  assert.ok(labels(view).includes(note))
  assert.equal(view.find(LIST)?.props?.disabled, true)
  await view.press({ text: 'Say a test phrase' })
  assert.equal(worker.tested, 1)
  await view.unmount()
})

test('a worker that does not answer shows an error, not an endless wait', async () => {
  const host = mockHost({
    requests: {
      'output.get': () => {
        throw new Error('worker stopped')
      }
    }
  })
  const view = await mount(panel, { host })
  assert.ok(labels(view).includes('Voice Alerts did not answer'))
  await view.unmount()
})
