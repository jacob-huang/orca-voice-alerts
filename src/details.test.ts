import { assert, test } from 'orca/testing'
import { pickDetails, questionFrom, readDetails, statusFilePath } from './details'

const file = (payload: unknown) => ({ entries: { p1: { receivedAt: 5, source: 'claude', payload } } })

test('reads the fields, whether the payload is an object or JSON text', () => {
  const payload = { state: 'done', agentType: 'codex', lastAssistantMessage: 'Fixed it.', toolName: 'Bash' }
  for (const form of [payload, JSON.stringify(payload)]) {
    const details = pickDetails(file(form), 'p1')!
    assert.equal(details.state, 'done')
    assert.equal(details.agentType, 'codex')
    assert.equal(details.lastMessage, 'Fixed it.')
    assert.equal(details.tool, 'Bash')
    assert.equal(details.receivedAt, 5)
  }
})

test('tool output is not treated as the agent speaking', () => {
  const details = pickDetails(file({ state: 'done', lastAssistantMessage: 'secret', lastAssistantMessageIsToolOutput: true }), 'p1')!
  assert.equal(details.lastMessage, undefined)
})

test('questions come from the prompt JSON', () => {
  assert.equal(questionFrom(JSON.stringify({ questions: [{ question: 'Which one?' }] })), 'Which one?')
  assert.equal(questionFrom('Plain text?'), 'Plain text?')
  assert.equal(questionFrom(JSON.stringify({ other: 1 })), undefined)
  assert.equal(questionFrom(undefined), undefined)
})

test('an unexpected file costs the details, never an exception', async () => {
  assert.equal(pickDetails(null, 'p1'), null)
  assert.equal(pickDetails({ entries: {} }, 'p1'), null)
  assert.equal(pickDetails({ entries: { p1: { payload: 'not json' } } }, 'p1'), null)
  assert.equal(pickDetails('nonsense', 'p1'), null)
  assert.equal(await readDetails('p1', '/nonexistent/last-status.json'), null)
})

test('the status file path follows the platform', () => {
  assert.equal(statusFilePath('linux', '/h'), '/h/.config/orca/agent-hooks/last-status.json')
  assert.equal(statusFilePath('darwin', '/h'), '/h/Library/Application Support/orca/agent-hooks/last-status.json')
})
