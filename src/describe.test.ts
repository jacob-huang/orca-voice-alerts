import { assert, test } from 'orca/testing'
import type { AgentDetails } from './details'
import { createDescriber, isFresh, type ListedAgent, type Workspace } from './describe'
import type { TurnRecord } from './transcript'
import type { AgentStatusEvent } from './alerts'

const AT = new Date(2026, 10, 6, 14, 41).getTime()
const on = { time: true, agentType: true, title: true, what: true, host: true, remote: false }
const base: AgentDetails = { state: 'done', receivedAt: AT, agentType: 'claude', lastMessage: 'Drafted the brief. More.', interrupted: false, sessionBoundary: false }
const event = (extra: Partial<AgentStatusEvent> = {}): AgentStatusEvent => ({
  workspaceId: 'r::/home/me/orca', paneKey: 'p1', state: 'done', title: 'CEO brief', receivedAt: AT, ...extra
})

const local: Workspace = { name: 'orca', host: 'devbox1', remote: false }

function setup(
  details: (AgentDetails | null)[] | AgentDetails | null,
  settings = on,
  listed?: ListedAgent | null | Error,
  record?: TurnRecord | null,
  workspace = local
) {
  const reads = Array.isArray(details) ? [...details] : null
  const logs: string[] = []
  const describer = createDescriber({
    readDetails: async () => (reads ? (reads.length > 1 ? reads.shift()! : reads[0]) : (details as AgentDetails | null)),
    workspace: async () => workspace,
    turnRecord: record === undefined ? undefined : async () => record,
    listedAgent:
      listed === undefined
        ? undefined
        : async () => {
            if (listed instanceof Error) throw listed
            return listed
          },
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
  assert.equal(norm(await describer.describe('finished', event())), pm('Claude agent in orca on devbox1 completed. Task: CEO brief. Done: Drafted the brief.'))
})

test('the time is when it happened, even if spoken later', async () => {
  const later = setup({ ...base, receivedAt: AT })
  assert.match((await later.describer.describe('finished', event()))!, /^2:41/)
})

test('each setting drops its part', async () => {
  const off = async (key: keyof typeof on) => setup(base, { ...on, [key]: false }).describer.describe('finished', event())
  assert.equal(await off('time'), 'Claude agent in orca on devbox1 completed. Task: CEO brief. Done: Drafted the brief.')
  assert.equal(norm(await off('agentType')), pm('An agent in orca on devbox1 completed. Task: CEO brief. Done: Drafted the brief.'))
  assert.equal(norm(await off('title')), pm('Claude agent in orca on devbox1 completed. Done: Drafted the brief.'))
  assert.equal(norm(await off('what')), pm('Claude agent in orca on devbox1 completed. Task: CEO brief.'))
  assert.equal(norm(await off('host')), pm('Claude agent in orca completed. Task: CEO brief. Done: Drafted the brief.'))
})

test('a stale message from an earlier turn is never read', async () => {
  const old = { ...base, receivedAt: AT - 60_000, lastMessage: 'Yesterday I did something else.' }
  const { describer, logs } = setup(old)
  const said = norm(await describer.describe('finished', event()))
  assert.equal(said, pm('Claude agent in orca on devbox1 completed. Task: CEO brief.'))
  assert.equal(logs.length, 1)
})

test('a file still in another state is not fresh, but waiting lets it catch up', async () => {
  const { describer } = setup([{ ...base, state: 'working', lastMessage: undefined }, base])
  assert.match((await describer.describe('finished', event()))!, /completed\. Task: CEO brief\. Done: Drafted the brief\.$/)
})

test('no details at all still makes an alert', async () => {
  const { describer } = setup(null)
  assert.equal(norm(await describer.describe('finished', event())), pm('An agent in orca on devbox1 completed. Task: CEO brief.'))
})

test("Orca's agent list names the agent before the status store has it", async () => {
  const { describer } = setup(null, on, { agentType: 'codex' })
  assert.equal(norm(await describer.describe('finished', event())), pm('Codex agent in orca on devbox1 completed. Task: CEO brief.'))
})

test("Orca's agent list wins over the status store for the agent type", async () => {
  const { describer } = setup(base, on, { agentType: 'codex' })
  assert.match((await describer.describe('finished', event()))!, /Codex agent in orca on devbox1 completed\./)
})

test('a dispatched task names the task, not its terminal title', async () => {
  const worker = event({ title: 'worker-task_0bc86ce1018e' })
  const dispatched = setup(base, on, { agentType: 'claude', task: 'Fix the login bug' })
  assert.equal(norm(await dispatched.describer.describe('finished', worker)), pm('Claude agent in orca on devbox1 completed. Task: Fix the login bug. Done: Drafted the brief.'))
  const undispatched = setup(base, on, { agentType: 'claude' })
  assert.match((await undispatched.describer.describe('finished', worker))!, /Task: worker 1018e\./)
  const off = setup(base, { ...on, title: false }, { agentType: 'claude', task: 'Fix the login bug' })
  assert.equal(norm(await off.describer.describe('finished', worker)), pm('Claude agent in orca on devbox1 completed. Done: Drafted the brief.'))
})

test("an agent missing from Orca's list, or a failed list, costs only the extra detail", async () => {
  assert.equal(norm(await setup(base, on, null).describer.describe('finished', event())), pm('Claude agent in orca on devbox1 completed. Task: CEO brief. Done: Drafted the brief.'))
  const failed = setup(base, on, new Error('agents.list failed'))
  assert.equal(norm(await failed.describer.describe('finished', event())), pm('Claude agent in orca on devbox1 completed. Task: CEO brief. Done: Drafted the brief.'))
})

test('stopping an agent yourself stays silent', async () => {
  assert.equal(await setup({ ...base, interrupted: true }).describer.describe('finished', event()), null)
  assert.equal(await setup({ ...base, sessionBoundary: true }).describer.describe('finished', event()), null)
})

test('a question is read; approval names only the tool', async () => {
  const blocked = { ...base, state: 'blocked', tool: 'Bash', lastMessage: undefined }
  const asked = await setup({ ...blocked, question: 'Which database?' }).describer.describe('needsInput', event({ state: 'blocked' }))
  assert.match(asked!, /in orca on devbox1 needs input\. Task: CEO brief\. Which database\?$/)
  const approval = await setup(blocked).describer.describe('needsInput', event({ state: 'blocked' }))
  assert.match(approval!, /in orca on devbox1 needs approval\. Task: CEO brief\. It wants to use Bash\.$/)
  const waiting = { ...blocked, state: 'waiting' }
  const plain = await setup(waiting).describer.describe('needsInput', event({ state: 'waiting' }))
  assert.match(plain!, /in orca on devbox1 needs input\. Task: CEO brief\.$/)
})

test('a good title is remembered when a later one says nothing', async () => {
  const { describer } = setup(base)
  describer.note(event({ title: 'G-2026-003 CEO brief' }), 'orca')
  describer.note(event({ title: '⠋ orca' }), 'orca')
  const said = await describer.describe('finished', event({ title: 'Codex ready' }))
  assert.match(said!, /Claude agent in orca on devbox1 completed\. Task: G-2026-003 CEO brief\./)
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
  assert.match(said!, /in orca on devbox1 needs input\. Task: CEO brief\.$/)
})

const UUID = '0bc86ce1-018e-4a04-b22c-4e7fbde88bcb'
const partly = (extra: Partial<AgentStatusEvent> = {}) => event({ state: 'working', mainAgent: { state: 'done' }, sessionId: UUID, ...extra })

test('a main agent that stops while sub-agents run is partly done: what is done, then what still runs', async () => {
  const { describer } = setup(null, on, { agentType: 'claude' }, { lastMessage: 'Drafted the brief. Two reviews are running.', running: 2 })
  assert.equal(
    norm(await describer.describe('partlyDone', partly())),
    pm('Claude agent in orca on devbox1 is partly done. Task: CEO brief. Done: Drafted the brief. Still in progress: 2 sub-agents.')
  )
})

test('partly done without a count, a message or a record still says that sub-agents run', async () => {
  const one = setup(null, on, { agentType: 'claude' }, { running: 1 })
  assert.equal(norm(await one.describer.describe('partlyDone', partly())), pm('Claude agent in orca on devbox1 is partly done. Task: CEO brief. Still in progress: 1 sub-agent.'))
  const unknown = setup(null, on, { agentType: 'claude' }, null)
  assert.equal(norm(await unknown.describer.describe('partlyDone', partly())), pm('Claude agent in orca on devbox1 is partly done. Task: CEO brief. Still in progress: sub-agents.'))
  const off = setup(null, { ...on, what: false }, { agentType: 'claude' }, { lastMessage: 'Drafted the brief.', running: 2 })
  assert.equal(norm(await off.describer.describe('partlyDone', partly())), pm('Claude agent in orca on devbox1 is partly done. Task: CEO brief. Still in progress: 2 sub-agents.'))
})

test("the agent's own record gives What when Orca's store is late, and the store wins when it is fresh", async () => {
  const late = setup({ ...base, receivedAt: AT - 60_000, lastMessage: 'An earlier turn.' }, on, undefined, { lastMessage: 'Merged all three sections. Nothing is left.' })
  assert.equal(norm(await late.describer.describe('finished', event({ sessionId: UUID }))), pm('Claude agent in orca on devbox1 completed. Task: CEO brief. Done: Merged all three sections.'))
  const fresh = setup(base, on, undefined, { lastMessage: 'From the record.' })
  assert.match((await fresh.describer.describe('finished', event({ sessionId: UUID })))!, /Done: Drafted the brief\.$/)
})

test("only a Claude agent with a session has a record to read", async () => {
  const record = { lastMessage: 'From the record, not for this agent.' }
  const codex = setup(null, on, { agentType: 'codex' }, record)
  assert.equal(norm(await codex.describer.describe('finished', event({ sessionId: UUID }))), pm('Codex agent in orca on devbox1 completed. Task: CEO brief.'))
  const noSession = setup(null, on, { agentType: 'claude' }, record)
  assert.equal(norm(await noSession.describer.describe('finished', event())), pm('Claude agent in orca on devbox1 completed. Task: CEO brief.'))
})

test('completed after partly done does not read the same message again', async () => {
  const { describer } = setup(null, on, { agentType: 'claude' }, { lastMessage: 'Drafted the brief.', running: 1 })
  assert.match((await describer.describe('partlyDone', partly()))!, /Done: Drafted the brief\. Still in progress: 1 sub-agent\.$/)
  assert.equal(norm(await describer.describe('finished', event({ sessionId: UUID }))), pm('Claude agent in orca on devbox1 completed. Task: CEO brief.'))
})

test('an agent on another machine is silent unless this machine speaks for others', async () => {
  const remote: Workspace = { name: 'orca', host: 'another machine', remote: true }
  assert.equal(await setup(base, on, undefined, undefined, remote).describer.describe('finished', event()), null)
  const all = setup(base, { ...on, remote: true }, undefined, undefined, remote)
  assert.equal(norm(await all.describer.describe('finished', event())), pm('Claude agent in orca on another machine completed. Task: CEO brief. Done: Drafted the brief.'))
})
