// Writes the file the site reads: every guide on this commit, with the commit and the result of
// the checks run that covered it. The site hides "current" statements unless that result is
// "success", and judges every review date itself, so this file never makes a stale fact visible.
//
// Beside it goes one file per language (guides.fr.json for guides.json) with the translated guides.
// Where a translation is behind the English, the text published before stays (translations.mjs).
//
// Usage:
//   COMMIT=<sha> COMPLETED_AT=<iso> node scripts/publish.mjs <out> [<previous> [<report>]]
//     A passing run: publishes this commit and carries the review record from <previous>.
//   COMMIT=<sha> COMPLETED_AT=<iso> node scripts/publish.mjs --failed <previous> <report|-> <out>
//     A failed run: keeps the previously published guides. See review.mjs for when a single
//     published claim is hidden.
import fs from 'node:fs'
import { loadGuides } from './lib.mjs'
import { afterFailedRun, afterPassingRun } from './review.mjs'
import { carryClaims, LANGUAGES, loadTranslations, localizeData } from './translations.mjs'

const { COMMIT, COMPLETED_AT } = process.env
const read = f => (f && f !== '-' && fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : null)
const inLanguage = (file, language) => file.replace(/\.json$/, `.${language}.json`)
const write = (out, data) => fs.writeFileSync(out, JSON.stringify(data, null, 2) + '\n')
if (!/^[0-9a-f]{40}$/.test(COMMIT ?? '') || !COMPLETED_AT) {
  console.error('Set COMMIT=<sha> and COMPLETED_AT=<iso>.')
  process.exit(1)
}
const run = { commit: COMMIT, at: COMPLETED_AT }

if (process.argv[2] === '--failed') {
  const [previous, report, out] = process.argv.slice(3)
  const prev = read(previous)
  if (!prev || !out) { console.error('Usage: publish.mjs --failed <previous> <report|-> <out>'); process.exit(1) }
  const data = afterFailedRun(prev, read(report), run)
  write(out, data)
  for (const language of LANGUAGES) {
    const translated = read(inLanguage(previous, language))
    if (translated) write(inLanguage(out, language), carryClaims(translated, data))
  }
  const hidden = data.review.log.filter(e => e.commit === COMMIT && e.hidden).map(e => e.id)
  console.log(`kept ${prev.source.commit.slice(0, 12)}; ${hidden.length ? `hid ${hidden.join(', ')}` : 'hid nothing'}`)
  process.exit(0)
}

const [out, previous, report] = process.argv.slice(2)
if (!out) { console.error('Usage: publish.mjs <out> [<previous> [<report>]]'); process.exit(1) }
const guides = loadGuides().map(({ file, doc }) => {
  if (!doc || typeof doc.path !== 'string' || !doc.path.startsWith('/topics/')) {
    throw new Error(`${file}: missing a /topics/ path`)
  }
  return { file, ...doc }
})
const next = {
  source: { repo: 'ethereumtv/guides', commit: COMMIT, verify: { conclusion: 'success', completed_at: COMPLETED_AT } },
  guides,
}
const data = afterPassingRun(read(previous), next, read(report), run)
write(out, data)
const translations = loadTranslations()
for (const language of LANGUAGES) {
  const published = previous && read(inLanguage(previous, language))
  write(inLanguage(out, language), localizeData(data, language, translations, published))
}
console.log(`published ${guides.length} guide(s) from ${COMMIT.slice(0, 12)}`)
