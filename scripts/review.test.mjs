// Run with: node --test scripts/
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { afterFailedRun, afterPassingRun } from './review.mjs'

const claim = (text, status = 'verified') => ({ type: 'current', text, status, checked: '2026-12-23', next_review: '2027-01-22', source: { url: 'https://github.com/ethereum/ERCs/blob/abc1234/ERCS/erc-1.md' } })
const published = () => ({
  source: { repo: 'ethereumtv/guides', commit: 'a'.repeat(40), verify: { conclusion: 'success', completed_at: '2026-12-23T01:00:00Z' } },
  guides: [{ path: '/topics/x/y', claims: { 'xx.cur.01': claim('Old wording.'), 'xx.cur.02': claim('Fine.') } }],
})
const fail = (id, reason = 'The sources do not state it.') => ({ id, pass: false, verdict: 'not_supported', reason, text: 'Old wording.' })
const pass = id => ({ id, pass: true, verdict: 'supported', reason: '' })
const run = (n, at = `2026-12-2${n}T00:00:00Z`) => ({ commit: String(n).repeat(40).slice(0, 40), at })
const status = (data, id) => data.guides[0].claims[id].status

test('one flaky failure keeps the last good file serving and hides nothing', () => {
  const before = published()
  const after = afterFailedRun(before, { results: [fail('xx.cur.01'), pass('xx.cur.02')] }, run(4))
  assert.equal(after.source.commit, before.source.commit)
  assert.equal(after.source.verify.conclusion, 'success')
  assert.equal(status(after, 'xx.cur.01'), 'verified')
  assert.equal(after.review.claims['xx.cur.01'].fails, 1)
  assert.equal(after.review.log.at(-1).kind, 'claim-failed')
  assert.equal(after.review.log.at(-1).hidden, false)
})

test('a second failure in a row hides only that claim', () => {
  const once = afterFailedRun(published(), { results: [fail('xx.cur.01')] }, run(4))
  const twice = afterFailedRun(once, { results: [fail('xx.cur.01')] }, run(5))
  assert.equal(status(twice, 'xx.cur.01'), 'held')
  assert.match(twice.guides[0].claims['xx.cur.01'].reason, /2 source checks in a row/)
  assert.equal(status(twice, 'xx.cur.02'), 'verified')
  assert.equal(twice.source.verify.conclusion, 'success')
})

test('a pass in between resets the count', () => {
  const once = afterFailedRun(published(), { results: [fail('xx.cur.01')] }, run(4))
  const ok = afterFailedRun(once, { results: [pass('xx.cur.01'), fail('xx.cur.02')] }, run(5))
  const again = afterFailedRun(ok, { results: [fail('xx.cur.01')] }, run(6))
  assert.equal(status(again, 'xx.cur.01'), 'verified')
  assert.equal(again.review.claims['xx.cur.01'].fails, 1)
})

test('a source that can no longer be read hides the claim at once', () => {
  const after = afterFailedRun(published(), { results: [fail('xx.cur.01', 'https://example.org/a answered 404')] }, run(4))
  assert.equal(status(after, 'xx.cur.01'), 'held')
  assert.match(after.guides[0].claims['xx.cur.01'].reason, /could not be read/)
})

test('a run that judged nothing keeps the file and logs it', () => {
  const after = afterFailedRun(published(), null, run(4))
  assert.equal(after.review.log.at(-1).kind, 'run-failed')
  assert.equal(status(after, 'xx.cur.01'), 'verified')
})

test('a failing claim that is not published yet hides nothing', () => {
  const after = afterFailedRun(published(), { results: [fail('xx.cur.09')] }, run(4))
  assert.equal(after.review.log.at(-1).published, false)
  assert.equal(after.review.log.at(-1).hidden, false)
})

test('rewording a claim after it failed is logged when the next run passes', () => {
  const failed = afterFailedRun(published(), { results: [fail('xx.cur.01')] }, run(4))
  const next = published()
  next.source.commit = 'b'.repeat(40)
  next.guides[0].claims['xx.cur.01'].text = 'New wording.'
  const after = afterPassingRun(failed, next, { results: [pass('xx.cur.01')] }, run(5))
  const entry = after.review.log.at(-1)
  assert.equal(entry.kind, 'reworded-after-fail')
  assert.equal(entry.before, 'Old wording.')
  assert.equal(entry.after, 'New wording.')
  assert.equal(after.review.claims['xx.cur.01'], undefined)
})

test('a hidden claim stays hidden on a passing run that did not check it', () => {
  const once = afterFailedRun(published(), { results: [fail('xx.cur.01')] }, run(4))
  const twice = afterFailedRun(once, { results: [fail('xx.cur.01')] }, run(5))
  const after = afterPassingRun(twice, published(), { results: [pass('xx.cur.02')] }, run(6))
  assert.equal(status(after, 'xx.cur.01'), 'held')
  const rechecked = afterPassingRun(after, published(), { results: [pass('xx.cur.01')] }, run(7))
  assert.equal(status(rechecked, 'xx.cur.01'), 'verified')
})

test('the log keeps a bounded history', () => {
  let data = published()
  for (let i = 0; i < 400; i++) data = afterFailedRun(data, null, { commit: 'c'.repeat(40), at: '2026-12-24T00:00:00Z' })
  assert.equal(data.review.log.length, 300)
})
