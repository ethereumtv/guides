// Run with: node --test scripts/*.test.mjs
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { carryClaims, checkTranslations, localizeData, localizeGuide, lostFacts, requiredStrings, tableOf, waiting, waitingReport } from './translations.mjs'

const guide = () => ({
  topic: 'x', path: '/topics/a/x', name: 'Gas', title: 'Gas, explained',
  seo: { title: 'Search title', description: 'Search text', claims: ['x.def.01'] },
  intro: [{ text: 'First.', claims: ['x.def.01'] }, { text: 'The limit is 60M.', claims: ['x.cur.01'] }],
  start_here: [{ talk: 't', title: 'A talk', speaker: 'Ada', event: 'Devcon', why: 'Why.', note: 'Note.', moments: [{ at: 1, label: 'Start' }] }],
  timeline: [{ date: '2025-05-07', text: 'Pectra.', claims: ['x.cur.01'] }],
  status: [{ name: 'EIP-1', what: 'A thing', status: 'Draft', text: 'It is a draft.', link: 'u', claims: ['x.cur.01'] }],
  claims: { 'x.def.01': { status: 'verified' }, 'x.cur.01': { status: 'verified' } },
})
const translate = g => ({
  topic: 'x', language: 'fr', reviewed: '2026-12-27',
  strings: requiredStrings(g).map(en => ({ en, fr: `fr ${en}` })),
})
const file = doc => ({ file: 'f', language: 'fr', topic: 'x', doc })

test('a full translation gives the same guide in the other language', () => {
  const fr = localizeGuide(guide(), tableOf(translate(guide())))
  assert.equal(fr.title, 'fr Gas, explained')
  assert.equal(fr.start_here[0].moments[0].label, 'fr Start')
  assert.equal(fr.start_here[0].speaker, 'Ada')
  assert.equal(fr.status[0].status, 'fr Draft')
  assert.equal(fr.status[0].status_en, 'Draft')
  assert.deepEqual(fr.claims, guide().claims)
})

test('when the English changes, the published translation stays until a new one is merged', () => {
  const doc = translate(guide())
  const published = localizeGuide(guide(), tableOf(doc))
  const edited = guide()
  edited.name = 'Gas fees'
  edited.seo.title = 'New search title'
  edited.intro[1].text = 'The limit is 100M.'
  edited.timeline[0].text = 'Pectra went live.'
  edited.status[0].status = 'Final'
  edited.start_here[0].note = 'New note.'
  edited.start_here[0].moments.push({ at: 9, label: 'New moment' })
  // npm run translations drops the old English, so only the published file still has the old text.
  const table = tableOf(translate(guide()))
  const fr = localizeGuide(edited, table, published)
  assert.equal(fr.name, 'fr Gas')
  assert.equal(fr.seo.title, 'fr Search title')
  assert.deepEqual(fr.intro.map(p => p.text), ['fr First.', 'fr The limit is 60M.'])
  assert.equal(fr.timeline[0].text, 'fr Pectra.')
  assert.equal(fr.status[0].status, 'fr Draft')
  assert.equal(fr.status[0].status_en, 'Draft')
  assert.equal(fr.start_here[0].note, 'fr Note.')
  assert.deepEqual(fr.start_here[0].moments.map(m => m.label), ['fr Start'])
  const { errors, notes } = checkTranslations([file(doc)], [{ doc: edited }])
  assert.deepEqual(errors, [])
  assert.match(notes[0], /7 string/)
  // It also survives the next publish, and gives way once the new translation is merged.
  assert.deepEqual(localizeGuide(edited, table, fr), fr)
  assert.equal(localizeGuide(edited, tableOf(translate(edited)), fr).intro[1].text, 'fr The limit is 100M.')
})

test('a new paragraph waits for its translation and never repeats another one', () => {
  const doc = translate(guide())
  const published = localizeGuide(guide(), tableOf(doc))
  const edited = guide()
  edited.intro.splice(1, 0, { text: 'Brand new.', claims: ['x.cur.01'] })
  assert.deepEqual(localizeGuide(edited, tableOf(doc), published).intro.map(p => p.text), ['fr First.', 'fr The limit is 60M.'])
})

test('a review date or a held claim still applies to a translation that is waiting', () => {
  const doc = translate(guide())
  const published = localizeGuide(guide(), tableOf(doc))
  const edited = guide()
  edited.intro[1].text = 'The limit is 100M.'
  edited.claims['x.cur.01'].status = 'held'
  assert.equal(localizeGuide(edited, tableOf(doc), published).claims['x.cur.01'].status, 'held')
})

test('the alert lists what waits, by guide, and is empty when nothing does', () => {
  const all = ['fr', 'es', 'pt-BR', 'hi', 'ar'].map(language => ({
    language, topic: 'x',
    doc: { language, strings: requiredStrings(guide()).map(en => ({ en, [language]: 'x' })) },
  }))
  assert.equal(waitingReport(waiting([{ doc: guide() }], all)), '')
  const edited = guide()
  edited.intro[0].text = 'Changed.'
  assert.equal(waitingReport(waiting([{ doc: edited }], all)), '### x\n\n- Changed. (fr, es, pt-BR, hi, ar)')
})

test('a guide whose title was never translated is not published in that language', () => {
  const edited = { ...guide(), title: 'New title' }
  assert.equal(localizeGuide(edited, tableOf(translate(guide()))), null)
  assert.deepEqual(localizeData({ source: {}, guides: [guide()] }, 'es', [file(translate(guide()))]).guides, [])
})

test('non-breaking spaces survive', () => {
  assert.equal(tableOf({ language: 'fr', strings: [{ en: 'Why?', fr: 'Pourquoi\u202F?\n' }] }).get('Why?'), 'Pourquoi\u202F?')
})

test('numbers and standards must survive translation', () => {
  assert.deepEqual(lostFacts('EIP-7702 used 16,777,216 gas', 'EIP-7702 : 16\u202F777\u202F216 gas'), [])
  assert.deepEqual(lostFacts('EIP-7702 in 2025', 'EIP-7701 en 2025'), ['7702', 'EIP-7702'])
  const doc = translate(guide())
  doc.strings.find(s => s.en === 'The limit is 60M.').fr = 'La limite est de 16 M.'
  assert.match(checkTranslations([file(doc)], [{ doc: guide() }]).errors[0], /lost 60/)
})

test('a translation nobody reviewed blocks the merge', () => {
  const doc = { ...translate(guide()), reviewed: '' }
  assert.match(checkTranslations([file(doc)], [{ doc: guide() }]).errors[0], /reviewed/)
})

test('a claim hidden after a failed run is hidden in every language', () => {
  const data = { source: { commit: 'b' }, guides: [guide()] }
  const fr = localizeData(data, 'fr', [file(translate(guide()))])
  data.guides[0].claims['x.cur.01'].status = 'held'
  const after = carryClaims(fr, { ...data, source: { commit: 'c' } })
  assert.equal(after.guides[0].claims['x.cur.01'].status, 'held')
  assert.equal(after.guides[0].title, 'fr Gas, explained')
})
