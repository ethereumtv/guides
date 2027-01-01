// Run with: node --test scripts/
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { carried } from './carry.mjs'

const claim = (over = {}) => ({ type: 'current', as_of: '2027-01-01', text: 'A fact.', source: { url: 'https://example.org/a' }, ...over })
const report = (over = {}) => ({ date: '2027-01-01', results: [{ id: 'xx.cur.01', pass: true, quotes: ['A fact.'], ...over }] })
const keeps = (r, old, now, today = '2027-01-02') =>
  carried(r, () => old, [{ id: 'xx.cur.01', file: 'guides/x.yaml', claim: now }], today).has('xx.cur.01')

test('an unchanged claim that passed keeps its pass', () => {
  assert.equal(keeps(report(), claim(), claim()), true)
})

test('a claim that failed is checked again', () => {
  assert.equal(keeps(report({ pass: false }), claim(), claim()), false)
})

test('any edit to what the check looks at means a new check', () => {
  for (const edit of [
    { text: 'Another fact.' }, { as_of: '2027-01-02' }, { type: 'definition' },
    { source: { url: 'https://example.org/b' } }, { source: { url: 'https://example.org/a', also: ['https://example.org/c'] } },
  ]) assert.equal(keeps(report(), claim(), claim(edit)), false)
})

test('a claim that is new, or a run that left no report, is checked', () => {
  assert.equal(keeps(report(), undefined, claim()), false)
  assert.equal(keeps(null, claim(), claim()), false)
})

test('a pass lasts a week, counted from the real check and not from the last carry', () => {
  assert.equal(keeps(report(), claim(), claim(), '2027-01-08'), true)
  assert.equal(keeps(report(), claim(), claim(), '2027-01-09'), false)
  assert.equal(keeps({ ...report({ checked: '2026-12-20' }), date: '2027-01-02' }, claim(), claim()), false)
})
