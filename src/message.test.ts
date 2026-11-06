import { assert, test } from 'orca/testing'
import { agentLabel, cleanTitle, clockTime, compose, firstSentence, speakableQuestion } from './message'

const parts = { kind: 'finished' as const, when: '2:41 PM', agent: 'Claude', title: 'CEO brief', where: 'orca', what: 'Drafted the three-page brief' }

test('the fixed format, and empty parts dropped', () => {
  assert.equal(compose(parts), '2:41 PM. Claude agent, CEO brief, in orca, finished: Drafted the three-page brief.')
  assert.equal(compose({ ...parts, title: null, what: null }), '2:41 PM. Claude agent, in orca, finished.')
  assert.equal(compose({ ...parts, agent: null, what: null }), '2:41 PM. CEO brief, in orca, finished.')
  assert.equal(compose({ ...parts, agent: null, title: null, what: null }), '2:41 PM. Agent in orca finished.')
  assert.equal(compose({ ...parts, agent: null, title: null, where: null, what: null, when: null }), 'An agent finished.')
  assert.equal(compose({ ...parts, when: null, what: null }), 'Claude agent, CEO brief, in orca, finished.')
})

test('verbs, approval and questions', () => {
  assert.equal(compose({ ...parts, kind: 'needsInput', what: 'Which database should I use?' }), '2:41 PM. Claude agent, CEO brief, in orca, needs input: Which database should I use?')
  assert.equal(compose({ ...parts, kind: 'needsInput', how: 'needs approval', what: 'to use Bash' }), '2:41 PM. Claude agent, CEO brief, in orca, needs approval: to use Bash.')
  assert.equal(compose({ ...parts, kind: 'failed', what: 'Tests could not start.' }), '2:41 PM. Claude agent, CEO brief, in orca, failed: Tests could not start.')
})

test('titles from real agents', () => {
  const cases: [string, string | null][] = [
    ['G-2026-003 CEO brief', 'G-2026-003 CEO brief'],
    ['Agent status and question announcements in Orca', 'Agent status and question announcements'],
    ['⠋ Ask coordinator for task | orca', 'Ask coordinator for task'],
    ['⠋ π - orca', null],
    ['⠸ orca', null],
    ['Codex ready', null],
    ['⠋ Codex', null],
    ['worker-task_0bc86ce1018e', 'worker 1018e']
  ]
  for (const [title, expected] of cases) assert.equal(cleanTitle(title, 'orca'), expected, title)
  assert.equal(cleanTitle('⠋ π - g003-research-blind', 'g003-research-blind'), null)
  assert.equal(cleanTitle(undefined, 'orca'), null)
})

test('agent labels', () => {
  assert.equal(agentLabel('claude'), 'Claude')
  assert.equal(agentLabel('pi'), 'Pi')
  assert.equal(agentLabel('unknown'), null)
  assert.equal(agentLabel('rogue\nname'), null)
  assert.equal(agentLabel(undefined), null)
})

test('the first sentence that says something', () => {
  assert.equal(firstSentence('Drafted the brief. Then I checked it.'), 'Drafted the brief.')
  assert.equal(firstSentence("Here's what I found:\n\nThe tests pass on Linux. More."), 'The tests pass on Linux.')
  assert.equal(firstSentence('Done.\n\nAll twelve files were updated.'), 'All twelve files were updated.')
  assert.equal(firstSentence('## Summary\n- **Fixed** the `login` bug today'), 'Fixed the login bug today')
  assert.equal(firstSentence('Done.'), null)
  assert.equal(firstSentence(undefined), null)
})

test('long messages are cut without a dangling word', () => {
  const said = firstSentence('one two three four five six seven eight nine ten eleven twelve thirteen fourteen in the rest of it')!
  assert.equal(said, 'one two three four five six seven eight nine ten eleven twelve thirteen fourteen')
})

test('paths, links and code are made speakable; likely secrets are not read at all', () => {
  assert.equal(firstSentence('Updated /home/alex/project/src/speaker.ts for macOS.'), 'Updated speaker.ts for macOS.')
  assert.equal(firstSentence('See [the docs](https://x.dev/a) for more.'), 'See the docs for more.')
  assert.equal(firstSentence('Saved it at https://x.dev/a/b for you.'), 'Saved it at a link for you.')
  assert.equal(firstSentence('Your new key is zz_fake_abcdefghijklmnopqrstuvwxyz123456 so keep it.'), null)
  assert.equal(firstSentence('It is committed as `da6fe98`.'), 'It is committed as da6fe98.')
  assert.equal(firstSentence('Ran the tool.\n```\nsecret stuff\n```'), 'Ran the tool.')
})

test('the time reads like a clock', () => {
  assert.match(clockTime(new Date(2026, 10, 6, 14, 41).getTime()), /^2:41\sPM$/)
  assert.match(clockTime(new Date(2026, 10, 6, 9, 5).getTime()), /^9:05\sAM$/)
})

test('questions get the same safeguards as messages, with more room', () => {
  assert.equal(speakableQuestion('Which **database** should I use?'), 'Which database should I use?')
  assert.equal(speakableQuestion('Should I edit /home/alex/project/src/speaker.ts now?'), 'Should I edit speaker.ts now?')
  assert.equal(speakableQuestion('Use key zz_fake_abcdefghijklmnopqrstuvwxyz123456 here?'), null)
  assert.equal(speakableQuestion(undefined), null)
  const long = Array.from({ length: 40 }, (_, i) => `w${i}`).join(' ')
  assert.equal(speakableQuestion(long)!.split(' ').length, 30)
})
