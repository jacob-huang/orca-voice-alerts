import { assert, test } from 'orca/testing'
import type { AgentDetails } from './details'
import { createDescriber, isFresh } from './describe'
import type { AgentStatusEvent } from './alerts'

const AT = new Date(2026, 10, 6, 14, 41).getTime()
const on = { time: true, agentType: true, title: true, what: true }
const base: AgentDetails = { state: 'done', receivedAt: AT, agentType: 'claude', lastMessage: 'Drafted the brief. More.', interrupted: false, sessionBoundary: false }
const event = (extra: Partial<AgentStatusEvent> = {}): AgentStatusEvent => ({
  workspaceId: 'r::/home/me/orca', paneKey: 'p1', state: 'done', title: 'CEO brief', receivedAt: AT, ...extra
})

function setup(details: (AgentDetails | null)[] | AgentDetails | null, settings = on) {
  const reads = Array.isArray(details) ? [...details] : null
  const logs: string[] = []
  const describer = createDescriber({
    readDetails: async () => (reads ? (reads.length > 1 ? reads.shift()! : reads[0]) : (details as AgentDetails | null)),
    workspaceName: async () => 'orca',
    settings: async () => settings,
    log: (m) => logs.push(m),
    retries: 2,
    retryMs: 1
  })
  return { describer, logs }
}

const pm = (text: string) => `2:41${' '}PM. ${text}`
const norm = (text: string | null) => text?.replace(/\s(PM|AM)/, ' $1') ?? null

test('all the parts together', async () => {
  const { describer } = setup(base)
  assert.equal(norm(await describer.describe('finished', event())), pm('Claude agent, CEO brief, in orca, finished: Drafted the brief.'))
})

test('the time is when it happened, even if spoken later', async () => {
  const later = setup({ ...base, receivedAt: AT })
  assert.match((await later.describer.describe('finished', event()))!, /^2:41/)
})

test('each setting drops its part', async () => {
  const off = async (key: keyof typeof on) => setup(base, { ...on, [key]: false }).describer.describe('finished', event())
  assert.equal(await off('time'), 'Claude agent, CEO brief, in orca, finished: Drafted the brief.')
  assert.equal(norm(await off('agentType')), pm('CEO brief, in orca, finished: Drafted the brief.'))
  assert.equal(norm(await off('title')), pm('Claude agent, in orca, finished: Drafted the brief.'))
  assert.equal(norm(await off('what')), pm('Claude agent, CEO brief, in orca, finished.'))
})

test('a stale message from an earlier turn is never read', async () => {
  const old = { ...base, receivedAt: AT - 60_000, lastMessage: 'Yesterday I did something else.' }
  const { describer, logs } = setup(old)
  const said = norm(await describer.describe('finished', event()))
  assert.equal(said, pm('Claude agent, CEO brief, in orca, finished.'))
  assert.equal(logs.length, 1)
})

test('a file still in another state is not fresh, but waiting lets it catch up', async () => {
  const { describer } = setup([{ ...base, state: 'working', lastMessage: undefined }, base])
  assert.match((await describer.describe('finished', event()))!, /finished: Drafted the brief\.$/)
})

test('no details at all still makes an alert', async () => {
  const { describer } = setup(null)
  assert.equal(norm(await describer.describe('finished', event())), pm('CEO brief, in orca, finished.'))
})

test('stopping an agent yourself stays silent', async () => {
  assert.equal(await setup({ ...base, interrupted: true }).describer.describe('finished', event()), null)
  assert.equal(await setup({ ...base, sessionBoundary: true }).describer.describe('finished', event()), null)
})

test('a question is read; approval names only the tool', async () => {
  const blocked = { ...base, state: 'blocked', tool: 'Bash', lastMessage: undefined }
  const asked = await setup({ ...blocked, question: 'Which database?' }).describer.describe('needsInput', event({ state: 'blocked' }))
  assert.match(asked!, /in orca, needs input: Which database\?$/)
  const approval = await setup(blocked).describer.describe('needsInput', event({ state: 'blocked' }))
  assert.match(approval!, /in orca, needs approval: to use Bash\.$/)
  const waiting = { ...blocked, state: 'waiting' }
  const plain = await setup(waiting).describer.describe('needsInput', event({ state: 'waiting' }))
  assert.match(plain!, /in orca, needs input\.$/)
})

test('a good title is remembered when a later one says nothing', async () => {
  const { describer } = setup(base)
  describer.note(event({ title: 'G-2026-003 CEO brief' }), 'orca')
  describer.note(event({ title: '⠋ orca' }), 'orca')
  const said = await describer.describe('finished', event({ title: 'Codex ready' }))
  assert.match(said!, /Claude agent, G-2026-003 CEO brief, in orca/)
})

test('freshness needs the same state and a recent clock', () => {
  assert.equal(isFresh(base, event()), true)
  assert.equal(isFresh({ ...base, state: 'working' }, event()), false)
  assert.equal(isFresh({ ...base, receivedAt: AT - 5000 }, event()), false)
  assert.equal(isFresh(null, event()), false)
})

test('a question too sensitive to read still says needs input, not approval', async () => {
  const secret = { ...base, state: 'blocked', tool: 'Bash', question: 'Use zz_fake_abcdefghijklmnopqrstuvwxyz123456 here?' }
  const said = await setup(secret).describer.describe('needsInput', event({ state: 'blocked' }))
  assert.match(said!, /in orca, needs input\.$/)
})
