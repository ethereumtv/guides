// Run with: node --test scripts/*.test.mjs
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { checkFull, citedClaims, minutesOf, shortGuide } from './full.mjs'
import { localizeGuide, requiredStrings, tableOf } from './translations.mjs'

const chapter = (id, blocks = [{ p: 'Some words.', claims: ['x.def.01'] }]) => ({ id, title: 'What is it?', takeaway: 'It is this.', blocks })
const part = (id, chapters) => ({ id, name: id, line: 'A line.', for: 'For everyone.', action: 'Start here', chapters })
const guide = () => ({
  topic: 'x', path: '/topics/a/x', name: 'Gas', title: 'Gas, explained',
  seo: { title: 'How it works', description: 'All of it.', claims: ['x.def.02'] },
  intro: [{ text: 'First.', claims: ['x.def.01'] }],
  start_here: [], timeline: [], status: [],
  parts: [
    part('basics', [chapter('one')]),
    part('deeper', [chapter('two', [{ steps: [{ t: 'Do it', d: 'Like this.', claims: ['x.def.02'] }] }])]),
    part('hood', [chapter('three', [{ p: 'See [the start](#one).' }]), chapter('four', [{ table: { head: ['A', 'B'], rows: [['1', '2']] } }])]),
  ],
  limits: 'Prices today.',
  claims: { 'x.def.01': { status: 'verified' }, 'x.def.02': { status: 'verified' } },
})
const problems = g => {
  const out = []
  checkFull(g, m => out.push(m), (ids, where) => { for (const id of ids) if (!g.claims[id]) out.push(`${where} cites unknown claim ${id}`) })
  return out
}
const withBlock = block => { const g = guide(); g.parts[0].chapters[0].blocks = [block]; return problems(g) }

test('a well-formed full guide passes', () => assert.deepEqual(problems(guide()), []))

test('the short form has one line per part, no chapters, and only the claims it shows', () => {
  const short = shortGuide(guide())
  assert.equal(short.parts, undefined)
  assert.equal(short.limits, undefined)
  assert.equal(short.seo, undefined, 'the search text stays with the whole text')
  assert.deepEqual(short.levels.map(l => [l.id, l.chapters, l.minutes]), [['basics', 1, 1], ['deeper', 1, 1], ['hood', 2, 1]])
  assert.deepEqual(Object.keys(short.claims), ['x.def.01'])
  assert.deepEqual([...citedClaims(guide())], ['x.def.01', 'x.def.02'])
})

test('a short guide is published as it is', () => {
  const { parts, limits, ...short } = guide()
  assert.equal(shortGuide(short), short)
})

test('reading time counts words, not code or tables', () => {
  const words = 'word '.repeat(660)
  assert.equal(minutesOf(part('p', [chapter('a', [{ p: words }, { code: words, caption: 'c' }])])), 3)
})

test('mistakes in a chapter are named', () => {
  assert.match(withBlock({ p: 'A.', formula: 'b' })[0], /exactly one of/)
  assert.match(withBlock({ text: 'A.' })[0], /exactly one of/)
  assert.match(withBlock({ p: 'Fast \u2014 and cheap.' })[0], /dashes/)
  assert.match(withBlock({ p: 'See [this](#nowhere).' })[0], /#nowhere/)
  assert.match(withBlock({ p: 'See [this](http://example.com).' })[0], /https/)
  assert.match(withBlock({ p: 'A.', claims: ['x.def.99'] })[0], /unknown claim/)
  assert.match(withBlock({ table: { head: ['A', 'B'], rows: [['1']] } })[0], /2 cells/)
  assert.match(withBlock({ table: { head: ['A'], rows: [[1]] } })[0], /as text/)
  assert.match(withBlock({ quote: { text: 'Hi.', talk: 't', at: 1, who: 'Ada' } })[0], /where/)
  const twice = guide(); twice.parts[1].chapters[0].id = 'one'
  assert.match(problems(twice)[0], /used twice/)
  const two = guide(); two.parts.pop()
  assert.match(problems(two)[0], /3 parts/)
})

test('a translated page has its boxes, in English where one waits', () => {
  const short = shortGuide(guide())
  const strings = requiredStrings(guide()).map(en => ({ en, fr: `fr ${en}` }))
  const fr = localizeGuide(short, tableOf({ language: 'fr', strings }))
  assert.deepEqual(fr.levels.map(l => [l.id, l.name, l.chapters]), [['basics', 'fr basics', 1], ['deeper', 'fr deeper', 1], ['hood', 'fr hood', 2]])
  const less = strings.filter(s => s.en !== 'deeper')
  const partly = localizeGuide(short, tableOf({ language: 'fr', strings: less }))
  assert.deepEqual(partly.levels.map(l => l.name), ['fr basics', 'deeper', 'fr hood'])
  assert.deepEqual(partly.untranslated, ['deeper'])
  const names = new Set(short.levels.flatMap(l => [l.name, l.for, l.action]))
  const none = strings.filter(s => !names.has(s.en))
  assert.equal(localizeGuide(short, tableOf({ language: 'fr', strings: none })).levels, undefined)
})
