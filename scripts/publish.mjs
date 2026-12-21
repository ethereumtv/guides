// Writes the file the site reads: every guide on this commit, with the commit and the result of
// the checks run that covered it. The site hides "current" statements unless that result is
// "success", and judges every review date itself, so this file never makes a stale fact visible.
// Usage: COMMIT=<sha> CONCLUSION=<success|failure|...> COMPLETED_AT=<iso> node scripts/publish.mjs <out>
import fs from 'node:fs'
import { loadGuides } from './lib.mjs'

const out = process.argv[2]
const { COMMIT, CONCLUSION, COMPLETED_AT } = process.env
if (!out || !/^[0-9a-f]{40}$/.test(COMMIT ?? '') || !CONCLUSION || !COMPLETED_AT) {
  console.error('Usage: COMMIT=<sha> CONCLUSION=<result> COMPLETED_AT=<iso> node scripts/publish.mjs <out>')
  process.exit(1)
}

const guides = loadGuides().map(({ file, doc }) => {
  if (!doc || typeof doc.path !== 'string' || !doc.path.startsWith('/topics/')) {
    throw new Error(`${file}: missing a /topics/ path`)
  }
  return { file, ...doc }
})

const data = {
  source: {
    repo: 'ethereumtv/guides',
    commit: COMMIT,
    verify: { conclusion: CONCLUSION, completed_at: COMPLETED_AT },
  },
  guides,
}
fs.writeFileSync(out, JSON.stringify(data, null, 2) + '\n')
console.log(`published ${guides.length} guide(s) from ${COMMIT.slice(0, 12)}, checks ${CONCLUSION}`)
