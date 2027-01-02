// How much of each full guide is translated, chapter by chapter. A chapter counts only when every
// passage a reader reads in it is translated and really is in that language: a passage that waits
// for an update, or that is still English, takes the whole chapter off the count.
//
// Usage: node scripts/coverage.mjs [--published [<folder or address>]] [--json] [--require <language>/<topic> ...]
//   --published  Reads what readers get (default: the "published" branch), not this folder.
//   --require    Fails unless every chapter of that guide is translated in that language.
import fs from 'node:fs'
import path from 'node:path'
import { chapterStrings, loadChapters, localizeChapter, needsTranslation, notTranslated } from './chapters.mjs'
import { chaptersOf, isFull } from './full.mjs'
import { loadGuides, root } from './lib.mjs'
import { LANGUAGES, norm } from './translations.mjs'

const PUBLISHED = 'https://raw.githubusercontent.com/ethereumtv/guides/published'

/**
 * Compares a chapter as shown in `language` with the English one, passage by passage. It trusts no
 * label: a passage that carries the language's name and is still English counts as English.
 */
export function chapterCoverage(english, shown, language) {
  const total = chapterStrings(english).length
  if (!shown || shown.language !== language) return { state: 'english', done: 0, total }
  const pairs = [[english.title, shown.title], [english.takeaway, shown.takeaway]]
  const walk = (a, b) => {
    for (const k of ['p', 'formula', 'caption', 'calc']) pairs.push([a[k], b?.[k]])
    for (const [i, h] of (a.table?.head ?? []).entries()) pairs.push([h, b?.table?.head?.[i]])
    for (const [i, r] of (a.table?.rows ?? []).entries()) r.forEach((x, j) => pairs.push([x, b?.table?.rows?.[i]?.[j]]))
    for (const [i, s] of (a.steps ?? []).entries()) pairs.push([s.t, b?.steps?.[i]?.t], [s.d, b?.steps?.[i]?.d])
    for (const [i, s] of (a.qa ?? []).entries()) pairs.push([s.q, b?.qa?.[i]?.q], [s.a, b?.qa?.[i]?.a])
    pairs.push([a.quote?.text, b?.quote?.text])
  }
  english.blocks.forEach((b, i) => walk(b, shown.blocks?.[i]?.language === 'en' ? null : shown.blocks?.[i]))
  const missing = new Set()
  for (const [en, text] of pairs) {
    if (!needsTranslation(en)) continue
    if (!text || notTranslated(en, text, language)) missing.add(norm(en))
  }
  return { state: missing.size ? 'partial' : 'translated', done: total - missing.size, total }
}

/** One row per guide and language: [{ topic, language, chapters: [{ id, state, done, total }] }]. */
export const coverage = (guides, shownIn) => guides.flatMap(g => LANGUAGES.map(language => {
  const shown = shownIn(g, language)
  return {
    topic: g.topic,
    language,
    chapters: chaptersOf(g).map(c => ({ id: c.id, ...chapterCoverage(c, shown?.find(x => x.id === c.id), language) })),
  }
}))
export const complete = row => row.chapters.length > 0 && row.chapters.every(c => c.state === 'translated')

export function report(rows) {
  if (!rows.length) return 'No full guide.'
  return rows.map(r => {
    const of = state => r.chapters.filter(c => c.state === state)
    const lines = [`${r.topic} ${r.language}: ${of('translated').length} of ${r.chapters.length} chapters translated`]
    for (const c of of('partial')) lines.push(`  ${c.id}: ${c.done} of ${c.total} passages`)
    if (of('english').length && of('english').length < r.chapters.length) lines.push(`  in English: ${of('english').map(c => c.id).join(', ')}`)
    return lines.join('\n')
  }).join('\n')
}

async function published(from) {
  const get = async name => {
    if (!/^https:/.test(from)) {
      const file = path.join(from, name)
      return fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : null
    }
    const res = await fetch(`${from}/${name}`)
    if (res.status === 404) return null
    // An answer we could not get is not "nothing translated", nor the opposite.
    if (!res.ok) throw new Error(`${name} answered ${res.status}`)
    return res.json()
  }
  const index = await get('guides.json')
  if (!index) throw new Error(`no guides.json at ${from}`)
  const guides = []
  const shown = new Map()
  for (const { topic } of index.guides.filter(g => g.levels?.length)) {
    const file = await get(`guides.full.${topic}.json`)
    if (!file) throw new Error(`guides.full.${topic}.json is missing`)
    guides.push(file.guide)
    for (const language of LANGUAGES) {
      const own = await get(`guides.full.${topic}.${language}.json`)
      if (own?.source.commit === file.source.commit) shown.set(`${topic} ${language}`, chaptersOf(own.guide))
    }
  }
  return { guides, shownIn: (g, language) => shown.get(`${g.topic} ${language}`) }
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.join(root, 'scripts', 'coverage.mjs')) {
  const args = process.argv.slice(2)
  const at = args.indexOf('--published')
  let rows
  if (at >= 0) {
    const from = args[at + 1] && !args[at + 1].startsWith('--') ? args[at + 1] : PUBLISHED
    const { guides, shownIn } = await published(from)
    rows = coverage(guides, shownIn)
  } else {
    const files = loadChapters()
    rows = coverage(loadGuides().map(g => g.doc).filter(isFull), (g, language) => {
      const doc = files.find(f => f.language === language && f.topic === g.topic)?.doc
      return doc && chaptersOf(g).map(c => localizeChapter(c, doc.chapters.find(x => x.id === c.id), language))
    })
  }
  console.log(args.includes('--json') ? JSON.stringify(rows, null, 2) : report(rows))
  const need = args.includes('--require') ? args.slice(args.indexOf('--require') + 1).filter(a => !a.startsWith('--')) : []
  const open = need.filter(x => !rows.some(r => `${r.language}/${r.topic}` === x && complete(r)))
  if (open.length) { console.error(`Not fully translated: ${open.join(', ')}`); process.exit(1) }
}
