import { chmodSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { assert, test } from 'orca/testing'
import { findOutput, listOutputs, nextOutput, parseOutputs, settingFor, type Output } from './outputs'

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

test('an output is found by its whole name first, then by a part of it, in any letter case', () => {
  const outputs = [dell, hdmi, headset, { name: 'hdmi', label: 'Second screen' }]
  assert.equal(findOutput(outputs, 'Radeon Digital Stereo (HDMI 4)'), hdmi)
  assert.equal(findOutput(outputs, ' dell '), dell)
  assert.equal(findOutput(outputs, 'bluez_output.B1_21.1'), headset)
  // A whole name wins over an earlier output that only holds the text.
  assert.equal(findOutput(outputs, 'HDMI')?.label, 'Second screen')
  assert.equal(findOutput(outputs, 'kitchen speaker'), null)
  assert.equal(findOutput(outputs, '  '), null)
  assert.equal(findOutput([], 'dell'), null)
})

test('the next output steps through each one, then back to the system output', () => {
  const outputs = [dell, hdmi]
  assert.equal(nextOutput(outputs, ''), dell)
  assert.equal(nextOutput(outputs, dell.label), hdmi)
  assert.equal(nextOutput(outputs, hdmi.label), null)
  // A chosen output that is away starts again at the first.
  assert.equal(nextOutput(outputs, 'headset that is off'), dell)
  assert.equal(nextOutput([], ''), null)
})

test('the setting keeps the readable name, unless it would find another output', () => {
  const left: Output = { name: 'alsa_output.left', label: 'USB Audio' }
  const right: Output = { name: 'alsa_output.right', label: 'usb audio' }
  assert.equal(settingFor(dell, [dell, hdmi]), dell.label)
  assert.equal(settingFor(left, [left, right]), 'alsa_output.left')
  assert.equal(settingFor(right, [left, right]), 'alsa_output.right')
  // Each stored value leads back to its own output, so stepping never sticks on one.
  const all = [dell, left, right, hdmi]
  for (const output of all) assert.equal(findOutput(all, settingFor(output, all)), output)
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
