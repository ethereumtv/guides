// Run with: node --test scripts/*.test.mjs
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import path from 'node:path'
import { broken, chapterStrings, checkChapters, countTranslated, localizeChapter, localizeFull, notTranslated, syncEntry, waitingChapters } from './chapters.mjs'
import { root } from './lib.mjs'
import { chapterCoverage, complete, coverage } from './coverage.mjs'
import { requiredStrings, tableOf } from './translations.mjs'

const chapter = () => ({
  id: 'one', title: 'What is it?', takeaway: 'It is this.',
  blocks: [
    { p: 'You pay for the work.', claims: ['x.def.01'] },
    { table: { head: ['', 'Cost'], rows: [['Transfer', '21,000'], ['`eth_call`', '0']] } },
    { code: 'a = 1', caption: 'From the source.' },
    { steps: [{ t: 'Do it', d: 'Like this.', claims: ['x.def.01'] }] },
  ],
})
const guide = () => ({
  topic: 'x', path: '/topics/a/x', name: 'Gas', title: 'Gas, explained',
  intro: [], start_here: [], timeline: [], status: [],
  parts: [{ id: 'basics', name: 'Basics', line: 'A line.', for: 'For all.', action: 'Start', chapters: [chapter(), { ...chapter(), id: 'two' }] }],
  limits: 'Prices today.',
  claims: { 'x.def.01': { status: 'verified' } },
})
const entry = (c, language = 'fr') => ({
  id: c.id, reviewed: '2027-01-02',
  strings: chapterStrings(c).map(en => ({ en, [language]: `fr ${en}` })),
})
const overview = g => tableOf({ language: 'fr', strings: requiredStrings(g).map(en => ({ en, fr: `fr ${en}` })) })
const file = (...chapters) => ({ file: 'f', language: 'fr', topic: 'x', doc: { topic: 'x', language: 'fr', chapters } })

test('the strings of a chapter are what is read: no code, no bare numbers', () => {
  assert.deepEqual(chapterStrings(chapter()), ['What is it?', 'It is this.', 'You pay for the work.', 'Cost', 'Transfer', 'From the source.', 'Do it', 'Like this.'])
})

test('a translated chapter keeps its claims, code and numbers', () => {
  const fr = localizeChapter(chapter(), entry(chapter()), 'fr')
  assert.equal(fr.language, 'fr')
  assert.equal(fr.blocks[0].p, 'fr You pay for the work.')
  assert.deepEqual(fr.blocks[0].claims, ['x.def.01'])
  assert.deepEqual(fr.blocks[1].table.rows, [['fr Transfer', '21,000'], ['`eth_call`', '0']])
  assert.equal(fr.blocks[2].code, 'a = 1')
  assert.ok(fr.blocks.every(b => b.language === undefined))
})

test('a correction reaches a translated page at once, and only that passage waits', () => {
  const edited = chapter()
  edited.blocks[0].p = 'You pay for the work, before 7 January.'
  const fr = localizeChapter(edited, entry(chapter()), 'fr')
  assert.equal(fr.language, 'fr')
  assert.equal(fr.blocks[0].p, 'You pay for the work, before 7 January.')
  assert.equal(fr.blocks[0].language, 'en')
  assert.equal(fr.blocks[3].steps[0].t, 'fr Do it')
  const g = guide()
  g.parts[0].chapters[0] = edited
  const list = waitingChapters([{ doc: g }], [file(entry(chapter()))])
  assert.deepEqual(list, [{ language: 'fr', topic: 'x, chapter one', strings: ['You pay for the work, before 7 January.'] }])
  assert.deepEqual(syncEntry(edited, entry(chapter()), 'fr').strings.filter(s => !s.fr).map(s => s.en), list[0].strings)
  const own = entry(chapter())
  for (const s of own.strings) s.fr = s.en.replace(/\p{L}+/gu, w => `z${w}`)
  const { errors, notes } = checkChapters([file(own)], [{ doc: g }])
  assert.deepEqual(errors, [])
  assert.match(notes[0], /1 passage/)
})

test('a chapter that is mostly rewritten goes back to English', () => {
  const edited = chapter()
  edited.blocks[0].p = 'New.'; edited.blocks[2].caption = 'New too.'; edited.blocks[3].steps[0].t = 'New as well'
  assert.deepEqual(localizeChapter(edited, entry(chapter()), 'fr'), { ...edited, language: 'en' })
  assert.equal(localizeChapter({ ...chapter(), title: 'New title' }, entry(chapter()), 'fr').language, 'en')
})

test('a guide says which of its chapters are still in English', () => {
  const g = guide()
  const fr = localizeFull(g, overview(g), file(entry(chapter())).doc, 'fr')
  assert.equal(fr.parts[0].name, 'fr Basics')
  assert.equal(fr.limits, 'fr Prices today.')
  assert.deepEqual(fr.parts[0].chapters.map(c => c.language), ['fr', 'en'])
  assert.equal(localizeFull(g, new Map(), null, 'fr'), null)
  // An edited line shows the new English, as the overview does.
  const edited = guide(); edited.parts[0].line = 'Another line.'
  const waiting = localizeFull(edited, overview(g), null, 'fr')
  assert.equal(waiting.parts[0].line, 'Another line.')
  assert.deepEqual(waiting.untranslated, ['Another line.'])
})

test('coverage counts a chapter only when every passage is translated', () => {
  const real = {
    'What is it?': 'De quoi s’agit-il ?', 'It is this.': 'C’est ceci.', 'You pay for the work.': 'Vous payez le travail effectué.',
    Cost: 'Coût', Transfer: 'Transfert', 'From the source.': 'Extrait de la source.', 'Do it': 'Faites-le', 'Like this.': 'Comme ceci.',
  }
  const own = { id: 'one', reviewed: '2027-01-02', strings: Object.entries(real).map(([en, fr]) => ({ en, fr })) }
  const shown = localizeChapter(chapter(), own, 'fr')
  assert.deepEqual(chapterCoverage(chapter(), shown, 'fr'), { state: 'translated', done: 8, total: 8 })
  // Labelled French, but one passage was left in English.
  shown.blocks[0].p = chapter().blocks[0].p
  assert.deepEqual(chapterCoverage(chapter(), shown, 'fr'), { state: 'partial', done: 7, total: 8 })
  assert.equal(chapterCoverage(chapter(), { ...chapter(), language: 'en' }, 'fr').state, 'english')
  const rows = coverage([guide()], (g, language) => (language === 'fr' ? [localizeChapter(chapter(), own, 'fr')] : undefined))
  assert.deepEqual(rows[0].chapters.map(c => c.state), ['translated', 'english'])
  assert.equal(rows.some(complete), false)
})

test('English left in a translation is caught', () => {
  assert.match(notTranslated('You pay for the work.', 'You pay for the work.', 'fr'), /English/)
  assert.match(notTranslated('You pay for the work.', 'You pay for the work.', 'ar'), /English/)
  assert.match(notTranslated('The base fee is burned by the protocol.', 'The base fee est brûlé by the protocol.', 'fr'), /reads as English/)
  assert.match(notTranslated('It is a fee for each block.', 'Gas fee har block mein', 'hi'), /script/)
  assert.equal(notTranslated('You pay for the work.', 'आप काम के लिए भुगतान करते हैं।', 'hi'), null)
  assert.equal(notTranslated('Geth, Nethermind, Besu, Erigon, Reth', 'Geth, Nethermind, Besu, Erigon, Reth', 'fr'), null)
})

test('numbers, code, links and bold survive', () => {
  assert.deepEqual(broken('Use `a` in **2025**, see [this](#one).', 'Utilisez `a` en **2025**, voir [ceci](#one).'), [])
  assert.equal(broken('Use `a` in **2025**, see [this](#one).', 'Utilisez `b` en 2024, voir [ceci](#two).').length, 4)
  const bad = entry(chapter()); bad.strings[0].fr = ''; bad.reviewed = ''
  const { errors } = checkChapters([file(bad)], [{ doc: guide() }])
  assert.match(errors[0], /reviewed/)
  assert.match(errors[1], /no translation/)
})

test('the list of what waits, which the alert reads, runs as a command', () => {
  const run = (script, ...args) => execFileSync('node', [path.join(root, 'scripts', script), ...args], { encoding: 'utf8' })
  assert.doesNotThrow(() => run('translations.mjs', '--waiting'))
  assert.ok(run('coverage.mjs').trim())
})

test('the overview counts only chapters with nothing left in English', () => {
  const g = guide()
  const boxes = { topic: 'x', levels: [{ id: 'basics', name: 'fr Basics', chapters: 2 }] }
  const count = doc => countTranslated(boxes, { language: 'fr', guide: localizeFull(g, overview(g), doc, 'fr') }).levels[0].translated
  const [one, two] = g.parts[0].chapters
  assert.equal(count({ chapters: [entry(one)] }), 1)
  assert.equal(count({ chapters: [entry(one), entry(two)] }), 2)
  one.blocks[0].p = 'You pay for the work, before 7 January.'
  assert.equal(count({ chapters: [entry(chapter()), entry(two)] }), 1)
  assert.equal(countTranslated(boxes, undefined).levels[0].translated, 0)
})
