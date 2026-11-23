import { assert, test } from 'orca/testing'
import { createAlerts, nameFromId, phaseOf, type AgentStatusEvent, type AgentState } from './alerts'

const SETTLE = 15
const wait = (ms = SETTLE * 3) => new Promise((resolve) => setTimeout(resolve, ms))
const ev = (state: AgentState, extra: Partial<AgentStatusEvent> = {}): AgentStatusEvent => ({
  workspaceId: 'w1',
  paneKey: 'p1',
  state,
  ...extra
})

function setup(options: { enabled?: boolean; graceMs?: number; now?: () => number; name?: string | null } = {}) {
  const said: string[] = []
  const alerts = createAlerts({
    say: (text) => said.push(text),
    enabled: () => options.enabled ?? true,
    describe: async (kind) => {
      const name = options.name === undefined ? 'webapps' : options.name
      const who = name ? `Agent in ${name}` : 'An agent'
      return `${who} ${kind === 'needsInput' ? 'needs input' : kind}`
    },
    graceMs: options.graceMs ?? 0,
    settleMs: SETTLE,
    now: options.now
  })
  return { said, alerts }
}

test('working to blocked, waiting and done each announce', async () => {
  for (const [state, text] of [
    ['blocked', 'Agent in webapps needs input'],
    ['waiting', 'Agent in webapps needs input'],
    ['done', 'Agent in webapps finished']
  ] as const) {
    const { said, alerts } = setup()
    alerts.handle(ev('working'))
    alerts.handle(ev(state))
    await wait()
    assert.deepEqual(said, [text])
  }
})

test('a failed outcome says failed; stopping an agent yourself says nothing', async () => {
  const { said, alerts } = setup()
  alerts.handle(ev('working'))
  alerts.handle(ev('done', { mainAgent: { state: 'done', outcome: 'failure' } }))
  await wait()
  alerts.handle(ev('working'))
  alerts.handle(ev('done', { mainAgent: { state: 'done', outcome: 'interruption' } }))
  await wait()
  assert.deepEqual(said, ['Agent in webapps failed'])
})

test('the main agent decides, so a subagent finishing is not the agent finishing', () => {
  assert.equal(phaseOf(ev('done', { mainAgent: { state: 'working' } })), 'working')
  // The main agent stopped, but its sub-agents keep the pane working.
  assert.equal(phaseOf(ev('working', { mainAgent: { state: 'done' } })), 'partlyDone')
  assert.equal(phaseOf(ev('blocked', { mainAgent: { state: 'done' } })), 'partlyDone')
  assert.equal(phaseOf(ev('done', { mainAgent: { state: 'done' } })), 'finished')
  assert.equal(phaseOf(ev('done')), 'finished')
  assert.equal(phaseOf(ev('working', { mainAgent: { state: 'done', outcome: 'failure' } })), 'failed')
  assert.equal(phaseOf(ev('working', { mainAgent: { state: 'done', outcome: 'interruption' } })), 'silent')
})

test('a repeated state speaks once', async () => {
  const { said, alerts } = setup()
  alerts.handle(ev('working'))
  alerts.handle(ev('blocked'))
  alerts.handle(ev('blocked'))
  await wait()
  alerts.handle(ev('blocked'))
  await wait()
  assert.equal(said.length, 1)
})

test('a state that does not settle stays quiet', async () => {
  const { said, alerts } = setup()
  alerts.handle(ev('working'))
  alerts.handle(ev('blocked'))
  alerts.handle(ev('working'))
  await wait()
  assert.deepEqual(said, [])
})

test('events during the startup grace only record state', async () => {
  let time = 0
  const { said, alerts } = setup({ graceMs: 100, now: () => time })
  alerts.handle(ev('working'))
  alerts.handle(ev('blocked'))
  await wait()
  assert.deepEqual(said, [])
  time = 200
  alerts.handle(ev('blocked'))
  await wait()
  assert.deepEqual(said, [], 'still blocked: not news')
  alerts.handle(ev('done'))
  await wait()
  assert.deepEqual(said, ['Agent in webapps finished'])
})

test('a pane first seen as done was not watched; first seen blocked still needs you', async () => {
  const { said, alerts } = setup()
  alerts.handle(ev('done', { paneKey: 'a' }))
  alerts.handle(ev('blocked', { paneKey: 'b' }))
  await wait()
  assert.deepEqual(said, ['Agent in webapps needs input'])
})

test('panes are tracked apart', async () => {
  const { said, alerts } = setup()
  for (const paneKey of ['a', 'b']) alerts.handle(ev('working', { paneKey }))
  for (const paneKey of ['a', 'b']) alerts.handle(ev('done', { paneKey }))
  await wait()
  assert.equal(said.length, 2)
})

test('disabled kinds and a missing workspace', async () => {
  const off = setup({ enabled: false })
  off.alerts.handle(ev('working'))
  off.alerts.handle(ev('done'))
  await wait()
  assert.deepEqual(off.said, [])
  const anon = setup({ name: null })
  anon.alerts.handle(ev('working'))
  anon.alerts.handle(ev('done'))
  await wait()
  assert.deepEqual(anon.said, ['An agent finished'])
})

test('dispose cancels what is pending', async () => {
  const { said, alerts } = setup()
  alerts.handle(ev('working'))
  alerts.handle(ev('done'))
  alerts.dispose()
  await wait()
  assert.deepEqual(said, [])
})

test('a workspace id names its folder', () => {
  assert.equal(nameFromId('abc::/home/me/Documents/orca'), 'orca')
  assert.equal(nameFromId('abc::/home/me/project/'), 'project')
  assert.equal(nameFromId('no-path'), null)
})

test('an alert described as null stays silent', async () => {
  const said: string[] = []
  const alerts = createAlerts({ say: (t) => said.push(t), enabled: () => true, describe: async () => null, graceMs: 0, settleMs: SETTLE })
  alerts.handle(ev('working'))
  alerts.handle(ev('done'))
  await wait()
  assert.deepEqual(said, [])
})

test('partly done speaks once, then completed speaks when the sub-agents are done too', async () => {
  const { said, alerts } = setup()
  alerts.handle(ev('working', { mainAgent: { state: 'working' } }))
  alerts.handle(ev('working', { mainAgent: { state: 'done' } }))
  await wait()
  // Orca repeats the event while the sub-agents run.
  alerts.handle(ev('working', { mainAgent: { state: 'done' } }))
  await wait()
  assert.deepEqual(said, ['Agent in webapps partlyDone'])
  alerts.handle(ev('done', { mainAgent: { state: 'done' } }))
  await wait()
  assert.deepEqual(said, ['Agent in webapps partlyDone', 'Agent in webapps finished'])
})

test('a sub-agent that wakes the main agent leads to a new alert when the main agent stops again', async () => {
  const { said, alerts } = setup()
  alerts.handle(ev('working', { mainAgent: { state: 'working' } }))
  alerts.handle(ev('working', { mainAgent: { state: 'done' } }))
  await wait()
  alerts.handle(ev('working', { mainAgent: { state: 'working' } }))
  alerts.handle(ev('working', { mainAgent: { state: 'done' } }))
  await wait()
  assert.deepEqual(said, ['Agent in webapps partlyDone', 'Agent in webapps partlyDone'])
})
