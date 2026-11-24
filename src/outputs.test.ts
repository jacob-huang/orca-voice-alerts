import { chmodSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { assert, test } from 'orca/testing'
import { asOutput, findOutput, listOutputs, nextOutput, parseOutputs, type Output } from './outputs'

const node = (mediaClass: string, name: unknown, description?: unknown) => ({
  type: 'PipeWire:Interface:Node',
  info: { props: { 'media.class': mediaClass, 'node.name': name, 'node.description': description } }
})

// The shape of what pw-dump prints, cut down to what is read.
const DUMP = JSON.stringify([
  { type: 'PipeWire:Interface:Core', info: { props: { 'core.name': 'pipewire-0' } } },
  node('Audio/Sink', 'alsa_output.usb-Dell_SL525.analog-stereo', 'Dell SL525 Speakerphone - USB Analog Stereo'),
  node('Audio/Source', 'alsa_input.usb-Dell_SL525.mono-fallback', 'Dell SL525 Speakerphone - USB Mono'),
  node('Stream/Output/Audio', 'speech-dispatcher-espeak-ng'),
  node('Audio/Sink', 'alsa_output.pci-0000_03_00.1.hdmi-stereo', '  Radeon Digital Stereo (HDMI 4)  '),
  node('Audio/Sink', 'bluez_output.B1_21.1'),
  node('Audio/Sink', 'auto_null', 'Dummy Output'),
  node('Audio/Sink', 7, 'No name'),
  { type: 'PipeWire:Interface:Node' },
  null
])

const dell: Output = { name: 'alsa_output.usb-Dell_SL525.analog-stereo', label: 'Dell SL525 Speakerphone - USB Analog Stereo' }
const hdmi: Output = { name: 'alsa_output.pci-0000_03_00.1.hdmi-stereo', label: 'Radeon Digital Stereo (HDMI 4)' }
const headset: Output = { name: 'bluez_output.B1_21.1', label: 'bluez_output.B1_21.1' }

test('only real sound outputs are listed, each with the name a person reads', () => {
  assert.deepEqual(parseOutputs(DUMP), [dell, hdmi, headset])
})

test('a dump that makes no sense gives no outputs', () => {
  assert.deepEqual(parseOutputs('not json'), [])
  assert.deepEqual(parseOutputs('{"type":"PipeWire:Interface:Node"}'), [])
  assert.deepEqual(parseOutputs(''), [])
})

test('a chosen output is found by PipeWire\'s name, then by the name a person reads; else it is away', () => {
  const outputs = [dell, hdmi, headset]
  assert.equal(findOutput(outputs, { ...hdmi }), hdmi)
  assert.equal(findOutput(outputs, { name: hdmi.name, label: 'An old label' }), hdmi)
  // PipeWire can rename a device when its mode changes; the readable name still finds it.
  assert.equal(findOutput(outputs, { name: 'alsa_output.usb-Dell_SL525.iec958-stereo', label: dell.label }), dell)
  assert.equal(findOutput(outputs, { name: 'bluez_output.gone', label: 'Kitchen speaker' }), null)
  assert.equal(findOutput([], dell), null)
})

test('the next output steps through each one, then back to the system output', () => {
  const outputs = [dell, hdmi]
  assert.equal(nextOutput(outputs, null), dell)
  assert.equal(nextOutput(outputs, dell), hdmi)
  assert.equal(nextOutput(outputs, hdmi), null)
  // A chosen output that is away starts again at the first.
  assert.equal(nextOutput(outputs, headset), dell)
  assert.equal(nextOutput([], null), null)
})

test('a stored choice counts only in its own form', () => {
  assert.deepEqual(asOutput({ name: 'alsa_output.x', label: 'Speakers' }), { name: 'alsa_output.x', label: 'Speakers' })
  assert.deepEqual(asOutput({ name: 'alsa_output.x' }), { name: 'alsa_output.x', label: 'alsa_output.x' })
  for (const bad of [null, undefined, 'alsa_output.x', 7, [], {}, { name: '' }, { name: 3, label: 'Speakers' }]) assert.equal(asOutput(bad), null)
})

test('the outputs are read from pw-dump, and a failure is reported', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'voice-alerts-test-'))
  try {
    const stub = (name: string, body: string) => {
      const path = join(dir, name)
      writeFileSync(path, `#!/bin/sh\n${body}\n`)
      chmodSync(path, 0o755)
      return path
    }
    writeFileSync(join(dir, 'dump.json'), DUMP)
    assert.deepEqual(await listOutputs(stub('pw-dump', `test $# -eq 0 && cat "${join(dir, 'dump.json')}"`)), [dell, hdmi, headset])
    await assert.rejects(listOutputs(stub('pw-dump-fails', 'exit 1')))
    await assert.rejects(listOutputs(join(dir, 'no-pw-dump')))
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
