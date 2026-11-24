import { assert, test } from 'orca/testing'
import { agentLabel, aliasLabel, cleanTask, cleanTitle, clockTime, compose, firstSentence, hostLabel, speakableQuestion, subAgents } from './message'

const parts = { kind: 'finished' as const, when: '2:41 PM', agent: 'Claude', where: 'orca', host: 'devbox1', task: 'CEO brief', what: 'Drafted the three-page brief' }

test('the fixed format, and empty parts dropped', () => {
  assert.equal(compose(parts), '2:41 PM. Claude agent in orca on devbox1 completed. Task: CEO brief. Done: Drafted the three-page brief.')
  assert.equal(compose({ ...parts, task: null, what: null }), '2:41 PM. Claude agent in orca on devbox1 completed.')
  assert.equal(compose({ ...parts, agent: null, what: null }), '2:41 PM. An agent in orca on devbox1 completed. Task: CEO brief.')
  assert.equal(compose({ ...parts, host: null, what: null }), '2:41 PM. Claude agent in orca completed. Task: CEO brief.')
  assert.equal(compose({ ...parts, where: null, what: null }), '2:41 PM. Claude agent on devbox1 completed. Task: CEO brief.')
  assert.equal(compose({ ...parts, agent: null, task: null, where: null, host: null, what: null, when: null }), 'An agent completed.')
  assert.equal(compose({ ...parts, when: null, what: null }), 'Claude agent in orca on devbox1 completed. Task: CEO brief.')
  assert.equal(compose({ ...parts, task: null }), '2:41 PM. Claude agent in orca on devbox1 completed. Done: Drafted the three-page brief.')
})

test('partly done says what is done, then what is still in progress', () => {
  const partly = { ...parts, kind: 'partlyDone' as const, what: 'Drafted the brief.', rest: '2 sub-agents' }
  assert.equal(compose(partly), '2:41 PM. Claude agent in orca on devbox1 is partly done. Task: CEO brief. Done: Drafted the brief. Still in progress: 2 sub-agents.')
  assert.equal(compose({ ...partly, what: null }), '2:41 PM. Claude agent in orca on devbox1 is partly done. Task: CEO brief. Still in progress: 2 sub-agents.')
  assert.equal(subAgents(2), '2 sub-agents')
  assert.equal(subAgents(1), '1 sub-agent')
  assert.equal(subAgents(0), 'sub-agents')
  assert.equal(subAgents(undefined), 'sub-agents')
})

test('verbs, approval and questions have no Done label', () => {
  assert.equal(compose({ ...parts, kind: 'needsInput', what: 'Which database should I use?' }), '2:41 PM. Claude agent in orca on devbox1 needs input. Task: CEO brief. Which database should I use?')
  assert.equal(compose({ ...parts, kind: 'needsInput', how: 'needs approval', what: 'It wants to use Bash' }), '2:41 PM. Claude agent in orca on devbox1 needs approval. Task: CEO brief. It wants to use Bash.')
  assert.equal(compose({ ...parts, kind: 'failed', what: 'Tests could not start.' }), '2:41 PM. Claude agent in orca on devbox1 failed. Task: CEO brief. Tests could not start.')
})

test('a task that ends its own sentence gets no second full stop', () => {
  assert.equal(compose({ ...parts, task: 'Which voice is best?', what: null }), '2:41 PM. Claude agent in orca on devbox1 completed. Task: Which voice is best?')
})

test('a machine is named by the first label of its host name', () => {
  assert.equal(hostLabel('devbox1'), 'devbox1')
  assert.equal(hostLabel('laptop1.local'), 'laptop1')
  assert.equal(hostLabel('M795S7'), 'M795S7')
  assert.equal(hostLabel('bad name; rm -rf'), null)
  assert.equal(hostLabel(''), null)
  assert.equal(hostLabel(undefined), null)
})

test('an alias for the machine is said as typed, without the marks that would break the sentence', () => {
  assert.equal(aliasLabel('Office desktop'), 'Office desktop')
  assert.equal(aliasLabel("  Robin's   mini-PC \n"), "Robin's mini-PC")
  assert.equal(aliasLabel('Dr. Box; rm -rf /'), 'Dr Box rm -rf')
  assert.equal(aliasLabel('工作站 2'), '工作站 2')
  assert.equal(aliasLabel('x'.repeat(60)), 'x'.repeat(40))
  // Nothing to say counts as no alias, so the host name is spoken.
  assert.equal(aliasLabel(''), null)
  assert.equal(aliasLabel('   '), null)
  assert.equal(aliasLabel('--'), null)
  assert.equal(aliasLabel('...'), null)
  assert.equal(aliasLabel(undefined), null)
  assert.equal(aliasLabel(42), null)
})

test('a dispatched task title is cleaned like a title, with the safeguards of What', () => {
  assert.equal(cleanTask('Fix the login bug', 'orca'), 'Fix the login bug')
  assert.equal(cleanTask('Fix the `login` bug in /home/alex/project/src/speaker.ts and add a test', 'orca'), 'Fix the login bug in speaker.ts')
  assert.equal(cleanTask('Rotate key zz_fake_abcdefghijklmnopqrstuvwxyz123456', 'orca'), null)
  assert.equal(cleanTask('   ', 'orca'), null)
  assert.equal(cleanTask(undefined, 'orca'), null)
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

test('long sentences are read in full', () => {
  const long = Array.from({ length: 60 }, (_, i) => `word${i}`).join(' ')
  assert.equal(firstSentence(`${long}. Next sentence here.`), `${long}.`)
})

test('paths, links and code are made speakable; likely secrets are not read at all', () => {
  assert.equal(firstSentence('Updated /home/alex/project/src/speaker.ts for macOS.'), 'Updated speaker.ts for macOS.')
  assert.equal(firstSentence('See [the docs](https://x.dev/a) for more.'), 'See the docs for more.')
  assert.equal(firstSentence('Saved it at https://x.dev/a/b for you.'), 'Saved it at a link for you.')
  assert.equal(firstSentence('Your new key is zz_fake_abcdefghijklmnopqrstuvwxyz123456 so keep it.'), null)
  assert.equal(firstSentence('It is committed as `da6fe98`.'), 'It is committed as da6fe98.')
  assert.equal(firstSentence('Ran the tool.\n```\nsecret stuff\n```'), 'Ran the tool.')
})

test('removed marks leave no stray space inside brackets or before punctuation', () => {
  assert.equal(firstSentence('The rewrite is pushed to `main` (commit `32963f8`), and the branch matches.'), 'The rewrite is pushed to main (commit 32963f8), and the branch matches.')
  assert.equal(firstSentence('It now passes (**all** 102 tests) on [`main`] today.'), 'It now passes (all 102 tests) on [main] today.')
  assert.equal(firstSentence('Renamed `old_name` to `new_name`; the tests pass.'), 'Renamed old name to new name; the tests pass.')
  assert.equal(speakableQuestion('Should I use `pnpm` (not `npm`)?'), 'Should I use pnpm (not npm)?')
  assert.equal(cleanTask('Fix `login` (urgent)', 'orca'), 'Fix login (urgent)')
})

test('the time reads like a clock', () => {
  assert.match(clockTime(new Date(2026, 10, 6, 14, 41).getTime()), /^2:41\sPM$/)
  assert.match(clockTime(new Date(2026, 10, 6, 9, 5).getTime()), /^9:05\sAM$/)
})

test('questions get the same safeguards as messages', () => {
  assert.equal(speakableQuestion('Which **database** should I use?'), 'Which database should I use?')
  assert.equal(speakableQuestion('Should I edit /home/alex/project/src/speaker.ts now?'), 'Should I edit speaker.ts now?')
  assert.equal(speakableQuestion('Use key zz_fake_abcdefghijklmnopqrstuvwxyz123456 here?'), null)
  assert.equal(speakableQuestion(undefined), null)
  const long = Array.from({ length: 60 }, (_, i) => `w${i}`).join(' ')
  assert.equal(speakableQuestion(long), long)
})
