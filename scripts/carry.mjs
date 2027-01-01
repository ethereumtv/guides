// Which claims an earlier run on the same pull request has already settled.
//
// The model can judge the same wording differently on a second run. Checking every claim again
// after each small fix means that a long guide almost never passes: with 288 claims and about four
// chance rejections per run, each run fails on claims that passed the time before. So a claim that
// passed keeps its pass while the pull request is open, if nothing about it has changed and the
// pass is recent. A claim that failed, or that was edited in any way, is always checked again.
// This is for pull requests only: after the merge, main checks every changed claim once more.

export const CARRY_DAYS = 7
const DAY = 86_400_000

/** Everything the check looks at. If any of it differs, the earlier answer says nothing. */
const asked = c => JSON.stringify([c.type, c.as_of ?? null, c.text, c.source.url, c.source.also ?? []])

/**
 * The results to keep, by claim id.
 * @param report verify-report.json of the earlier run, or null
 * @param before the claim as it was on the commit that run checked, given (file, id)
 * @param pick the claims to check now: { id, file, claim }
 * @param today yyyy-mm-dd
 */
export function carried(report, before, pick, today) {
  const earlier = new Map((report?.results ?? []).filter(r => r.pass === true).map(r => [r.id, r]))
  const out = new Map()
  for (const { id, file, claim } of pick) {
    const r = earlier.get(id)
    const old = r && before(file, id)
    if (!old || asked(old) !== asked(claim)) continue
    const checked = r.checked ?? report.date
    const age = (Date.parse(today) - Date.parse(checked)) / DAY
    if (age >= 0 && age <= CARRY_DAYS) out.set(id, { ...r, file, checked, carried: true })
  }
  return out
}
