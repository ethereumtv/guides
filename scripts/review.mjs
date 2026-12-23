// What a checks run does to the published file, kept apart from publish.mjs so it can be tested.
//
// The model behind the source check can judge the same wording differently on a second run. One
// failure is therefore a signal to look again, not proof that a fact is wrong:
// - A failed run never publishes the commit it checked. The last good file keeps serving.
// - A claim that is already published is hidden (its status becomes "held") only when it fails two
//   runs in a row, or at once when its source can no longer be read (a 4xx answer).
// - Every failure goes into review.log on the published file, and so does any later edit to the
//   wording of a claim that had failed, so a claim reworded only to get past the check is visible.
// - A hidden claim stays hidden on later files until a run checks it again and it passes.
// Review dates are untouched: the site still hides a claim on its next_review date whatever happens.

export const STRIKES = 2
const LOG_LIMIT = 300

const SOURCE_GONE = /answered 4\d\d\b/

function claimsById(data) {
  const out = new Map()
  for (const g of data?.guides ?? []) for (const [id, c] of Object.entries(g.claims ?? {})) out.set(id, c)
  return out
}

const emptyReview = () => ({ claims: {}, log: [] })
const trimLog = log => log.slice(-LOG_LIMIT)

/**
 * The file to publish after a failed checks run.
 * @param previous the file now on the published branch
 * @param report verify-report.json from the failed run, or null if the check never produced one
 * @param run { commit, at } the commit that was checked and when the run finished
 */
export function afterFailedRun(previous, report, run) {
  const data = structuredClone(previous)
  const review = data.review ?? emptyReview()
  const published = claimsById(data)
  const results = report?.results ?? []

  if (!results.length) {
    review.log.push({ at: run.at, commit: run.commit, kind: 'run-failed', reason: 'The checks failed before any claim was judged; the last good file keeps serving.' })
  }

  for (const r of results) {
    if (r.pass) { delete review.claims[r.id]; continue }
    const live = published.get(r.id)
    const fails = (review.claims[r.id]?.fails ?? 0) + 1
    const gone = SOURCE_GONE.test(r.reason ?? '')
    const hide = Boolean(live) && live.status === 'verified' && (gone || fails >= STRIKES)
    const wasHidden = review.claims[r.id]?.hidden === true
    review.claims[r.id] = { fails, last_failed: run.at, commit: run.commit, reason: r.reason ?? '', text: r.text ?? live?.text ?? '', hidden: hide || wasHidden }
    review.log.push({
      at: run.at, commit: run.commit, id: r.id, kind: 'claim-failed', fails,
      published: Boolean(live), hidden: hide, reason: r.reason ?? '',
    })
    if (hide) {
      live.status = 'held'
      live.reason = gone
        ? `Hidden on ${run.at.slice(0, 10)}: its source could not be read.`
        : `Hidden on ${run.at.slice(0, 10)} after failing ${fails} source checks in a row.`
    }
  }

  review.log = trimLog(review.log)
  data.review = review
  return data
}

/**
 * Carries the review record onto a newly published file after a passing run, clears the claims
 * that passed, and logs any claim whose wording changed after it had failed.
 */
export function afterPassingRun(previous, next, report, run) {
  const data = structuredClone(next)
  const review = structuredClone(previous?.review ?? emptyReview())
  const current = claimsById(data)
  for (const [id, entry] of Object.entries(review.claims)) {
    const now = current.get(id)
    if (now && entry.text && now.text !== entry.text) {
      review.log.push({ at: run.at, commit: run.commit, id, kind: 'reworded-after-fail', before: entry.text, after: now.text })
    }
  }
  for (const r of report?.results ?? []) if (r.pass) delete review.claims[r.id]
  for (const id of Object.keys(review.claims)) if (!current.has(id)) delete review.claims[id]
  // A claim hidden by failed checks stays hidden until a run checks it again and it passes.
  for (const [id, entry] of Object.entries(review.claims)) {
    const c = current.get(id)
    if (entry.hidden && c && c.status === 'verified') {
      c.status = 'held'
      c.reason = `Hidden on ${entry.last_failed.slice(0, 10)} after failed source checks; waiting for a passing check.`
    }
  }
  review.log = trimLog(review.log)
  data.review = review
  return data
}
