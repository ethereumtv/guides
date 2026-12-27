// Writes the file the site reads: every guide on this commit, with the commit and the result of
// the checks run that covered it. The site hides "current" statements unless that result is
// "success", and judges every review date itself, so this file never makes a stale fact visible.
//
// Beside it goes one file per language (guides.fr.json for guides.json) with the translated guides.
// Where a translation is behind the English, the text published before stays (translations.mjs).
//
// A guide with parts (full.mjs) is in guides.json in its short form, as the topic page shows it. Its
// own page reads guides.full.<topic>.json. guides.full.json holds every guide in full: it is what
// the next run starts from, so a claim that only a chapter cites keeps its review record too.
//
// Usage:
//   COMMIT=<sha> COMPLETED_AT=<iso> node scripts/publish.mjs <out> [<previous> [<report>]]
//     A passing run: publishes this commit and carries the review record from <previous>.
//   COMMIT=<sha> COMPLETED_AT=<iso> node scripts/publish.mjs --failed <previous> <report|-> <out>
//     A failed run: keeps the previously published guides. See review.mjs for when a single
//     published claim is hidden.
import fs from 'node:fs'
import { isFull, shortGuide } from './full.mjs'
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
const FULL = 'full'
/** What the last run published, in full; before the first full guide, that is guides.json itself. */
const readPrevious = file => read(file && inLanguage(file, FULL)) ?? read(file)
/** Writes the English files and returns the one the topic pages read. */
function writeEnglish(out, data) {
  const short = { ...data, guides: data.guides.map(shortGuide) }
  write(out, short)
  write(inLanguage(out, FULL), data)
  for (const guide of data.guides.filter(isFull)) {
    write(inLanguage(out, `${FULL}.${guide.topic}`), { source: data.source, guide })
  }
  return short
}
const run = { commit: COMMIT, at: COMPLETED_AT }

if (process.argv[2] === '--failed') {
  const [previous, report, out] = process.argv.slice(3)
  const prev = readPrevious(previous)
  if (!prev || !out) { console.error('Usage: publish.mjs --failed <previous> <report|-> <out>'); process.exit(1) }
  const data = afterFailedRun(prev, read(report), run)
  const short = writeEnglish(out, data)
  for (const language of LANGUAGES) {
    const translated = read(inLanguage(previous, language))
    if (translated) write(inLanguage(out, language), carryClaims(translated, short))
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
const data = afterPassingRun(readPrevious(previous), next, read(report), run)
const short = writeEnglish(out, data)
const translations = loadTranslations()
for (const language of LANGUAGES) {
  const published = previous && read(inLanguage(previous, language))
  write(inLanguage(out, language), localizeData(short, language, translations, published))
}
console.log(`published ${guides.length} guide(s) from ${COMMIT.slice(0, 12)}`)
