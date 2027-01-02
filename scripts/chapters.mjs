// Translated chapters of the full guides. The overview of a guide is in
// guides/translations/<language>/<topic>.yaml; its chapters are in
// guides/translations/<language>/chapters/<topic>.yaml, one entry per chapter, each a list of the
// chapter's English strings beside their translation.
//
// One walk over a chapter (mapChapter) decides what its strings are. The sync, the checks, the
// coverage report and the published file all use it, so none of them can count a string that
// another one misses.
//
// When the English of a chapter changes, only the passages that changed wait for a translation.
// Until then the site shows those passages in the new English, never the old translation: a full
// guide gives instructions, and a correction must reach every reader at once.
//
// Usage: node scripts/chapters.mjs start <language> <topic> [chapter ...]
//   Adds the chapters (default: all) to the translation file, with empty translations.
//        node scripts/chapters.mjs sync
//   Brings every chapter already in a file in line with the English.
import fs from 'node:fs'
import path from 'node:path'
import * as yaml from 'js-yaml'
import { chaptersOf, isFull } from './full.mjs'
import { loadGuides, root } from './lib.mjs'
import { LANGUAGES, localizeGuide, lostFacts, norm, tidy, translationsDir } from './translations.mjs'

/** The text around `code`, links' addresses and markup: what a translator changes. */
export const words = s => norm(s)
  .replace(/`[^`]*`/g, ' ')
  .replace(/\]\([^)]*\)/g, ' ')
  .replace(/https?:\/\/\S+/g, ' ')
/** A cell such as "12.5%" or "`eth_call`" reads the same in every language. */
export const needsTranslation = s => typeof s === 'string' && /\p{L}/u.test(words(s))

/** A block with `f` applied to each string a reader reads in it. Code stays as it is written. */
function mapBlock(b, f) {
  const t = s => (needsTranslation(s) ? f(s) : s)
  const out = { ...b }
  for (const k of ['p', 'formula', 'caption', 'calc']) if (b[k] != null) out[k] = t(b[k])
  if (b.table) out.table = { ...b.table, head: b.table.head.map(t), rows: b.table.rows.map(r => r.map(t)) }
  if (b.steps) out.steps = b.steps.map(s => ({ ...s, t: t(s.t), d: t(s.d) }))
  if (b.qa) out.qa = b.qa.map(s => ({ ...s, q: t(s.q), a: t(s.a) }))
  if (b.quote) out.quote = { ...b.quote, text: t(b.quote.text) }
  return out
}
const stringsOfBlock = b => { const out = []; mapBlock(b, s => { out.push(norm(s)); return s }); return out }

/** Every string of a chapter that a translation needs, once each, in reading order. */
export const chapterStrings = c => [...new Set([c.title, c.takeaway].filter(needsTranslation).map(norm)
  .concat(c.blocks.flatMap(stringsOfBlock)))]

export function loadChapters() {
  return LANGUAGES.flatMap(language => {
    const dir = path.join(translationsDir, language, 'chapters')
    if (!fs.existsSync(dir)) return []
    return fs.readdirSync(dir).filter(f => f.endsWith('.yaml')).sort().map(f => ({
      file: `guides/translations/${language}/chapters/${f}`,
      language,
      topic: f.replace(/\.yaml$/, ''),
      doc: yaml.load(fs.readFileSync(path.join(dir, f), 'utf8')),
    }))
  })
}

const tableOfChapter = (entry, language) => new Map((entry?.strings ?? [])
  .filter(s => s?.en && s[language]).map(s => [norm(s.en), tidy(s[language])]))

/**
 * One chapter in another language. `language` says what it is written in: the language asked for
 * when it is translated, "en" when it is not. In a translated chapter, a block that waits for its
 * translation is the English one and carries `language: en`.
 */
export function localizeChapter(chapter, entry, language) {
  const table = tableOfChapter(entry, language)
  const has = s => table.has(norm(s))
  const english = { ...chapter, language: 'en' }
  if (![chapter.title, chapter.takeaway].filter(needsTranslation).every(has)) return english
  const tr = s => (needsTranslation(s) ? table.get(norm(s)) : s)
  let waiting = 0
  const blocks = chapter.blocks.map(b => {
    if (stringsOfBlock(b).every(has)) return mapBlock(b, tr)
    waiting += 1
    return { ...b, language: 'en' }
  })
  // Mostly English again: one language reads better than a patchwork.
  if (waiting > chapter.blocks.length / 2) return english
  return { ...chapter, title: tr(chapter.title), takeaway: tr(chapter.takeaway), blocks, language }
}

/**
 * The whole text in another language, or null when the guide's overview was never translated.
 * `previous` is that file as published now; it stands in for an overview string that waits.
 */
export function localizeFull(g, overview, doc, language, previous = null) {
  const guide = localizeGuide(g, overview, previous)
  if (!guide) return null
  const tr = s => overview.get(norm(s))
  const parts = g.parts.map(p => {
    const old = previous?.parts?.find(x => x.id === p.id)
    return {
      ...p,
      name: tr(p.name) ?? old?.name,
      line: tr(p.line) ?? old?.line,
      for: tr(p.for) ?? old?.for,
      action: tr(p.action) ?? old?.action,
      chapters: p.chapters.map(c => localizeChapter(c, doc?.chapters?.find(x => x?.id === c.id), language)),
    }
  })
  if (parts.some(p => !p.name || !p.line || !p.for || !p.action)) return null
  const { limits, levels, ...rest } = guide
  const left = g.limits && (tr(g.limits) ?? previous?.limits)
  return { ...rest, parts, ...(left ? { limits: left } : {}) }
}

/** Each box of a localized overview says how many of its chapters are wholly translated. */
export function countTranslated(overview, full) {
  if (!overview.levels) return overview
  const whole = c => c.language === full?.language && !c.blocks.some(b => b.language === 'en')
  return {
    ...overview,
    levels: overview.levels.map(l => ({
      ...l,
      translated: full?.guide.parts.find(p => p.id === l.id)?.chapters.filter(whole).length ?? 0,
    })),
  }
}

/* ---------------------------------------------------------------- */
/* Is it really translated?                                         */
/* ---------------------------------------------------------------- */

const SCRIPT = { hi: /\p{Script=Devanagari}/gu, ar: /\p{Script=Arabic}/gu }
const ENGLISH = new Set('the of and is are was were that this with which for from by it its they their not when what how you your can has have be to in an'.split(' '))
const tokens = s => words(s).match(/[\p{L}\p{M}'’]+/gu) ?? []

/** Why a text does not read as a translation into `language`, or null. Short names may stay. */
export function notTranslated(en, text, language) {
  const list = tokens(text)
  if (list.length < 4) return null
  if (norm(en) === norm(text) && list.filter(w => ENGLISH.has(w.toLowerCase())).length) return 'is the English text'
  if (SCRIPT[language]) {
    // Latin names and terms are usual in both languages, but not a sentence without the script.
    const own = (words(text).match(SCRIPT[language]) ?? []).length
    if (own === 0 && tokens(en).some(w => ENGLISH.has(w.toLowerCase()))) return `has no word in the script of ${language}`
  }
  if (list.length >= 6 && list.filter(w => ENGLISH.has(w.toLowerCase())).length / list.length > 0.25) return 'still reads as English'
  return null
}

const spans = s => (norm(s).match(/`[^`]+`/g) ?? []).sort().join(' ')
const links = s => [...norm(s).matchAll(/\]\(([^)]*)\)/g)].map(m => m[1]).sort().join(' ')
/** What a translation changed that it may not: numbers, EIPs, code, links, bold. */
export function broken(en, text) {
  const out = []
  const lost = lostFacts(en, text)
  if (lost.length) out.push(`lost ${lost.join(', ')}`)
  if (spans(en) !== spans(text)) out.push('changed the text between backticks')
  if (links(en) !== links(text)) out.push('changed a link')
  if ((en.match(/\*\*/g) ?? []).length !== (text.match(/\*\*/g) ?? []).length) out.push('lost or added **bold**')
  if (/[\u2013\u2014]/.test(text)) out.push('has an en or em dash')
  return out
}

/** Problems that block a merge, and notes for chapters whose English has moved on. */
export function checkChapters(files, guides) {
  const errors = []
  const notes = []
  for (const { file, language, topic, doc } of files) {
    const err = m => errors.push(`${file}: ${m}`)
    const guide = guides.find(g => g.doc?.topic === topic)?.doc
    if (!guide || !isFull(guide)) { err(`no full guide called ${topic}`); continue }
    if (doc?.topic !== topic || doc?.language !== language) err('topic and language must match the file path')
    if (!Array.isArray(doc?.chapters)) { err('missing chapters'); continue }
    const ids = new Set()
    for (const entry of doc.chapters) {
      const where = `chapter ${entry?.id}`
      if (ids.has(entry?.id)) err(`${where} is listed twice`)
      ids.add(entry?.id)
      if (!/^\d{4}-\d{2}-\d{2}$/.test(entry?.reviewed ?? '')) err(`${where}: reviewed must be the date (YYYY-MM-DD) of the independent review`)
      const seen = new Set()
      for (const s of entry?.strings ?? []) {
        const en = norm(s?.en ?? '')
        const text = s?.[language]
        const at = `${where}: "${en.length > 50 ? `${en.slice(0, 50)}...` : en}"`
        if (!en) { err(`${where}: an entry has no English`); continue }
        if (seen.has(en)) err(`${at} is listed twice`)
        seen.add(en)
        if (typeof text !== 'string' || !text.trim()) { err(`${at} has no translation`); continue }
        for (const problem of broken(en, text)) err(`${at} ${problem}`)
        const why = notTranslated(en, text, language)
        if (why) err(`${at} ${why}`)
      }
      const chapter = chaptersOf(guide).find(c => c.id === entry?.id)
      if (!chapter) { notes.push(`${file}: ${where} is no longer in the guide`); continue }
      const missing = chapterStrings(chapter).filter(s => !seen.has(s))
      if (missing.length) notes.push(`${file}: ${where}: ${missing.length} passage(s) changed; the site shows them in English until they are translated`)
    }
  }
  return { errors, notes }
}

/** What waits in chapters that are already in a file: [{ language, topic, strings }]. */
export function waitingChapters(guides, files) {
  return files.flatMap(({ language, topic, doc }) => {
    const guide = guides.find(g => g.doc.topic === topic)?.doc
    return chaptersOf(guide ?? {}).flatMap(c => {
      const entry = doc?.chapters?.find(x => x?.id === c.id)
      if (!entry) return []
      const table = tableOfChapter(entry, language)
      const strings = chapterStrings(c).filter(s => !table.has(s))
      return strings.length ? [{ language, topic: `${topic}, chapter ${c.id}`, strings }] : []
    })
  })
}

/** The entry for a chapter with its current strings, keeping every translation that still fits. */
export function syncEntry(chapter, entry, language) {
  const table = tableOfChapter(entry, language)
  return {
    id: chapter.id,
    reviewed: entry?.reviewed ?? '',
    strings: chapterStrings(chapter).map(en => ({ en, [language]: table.get(en) ?? '' })),
  }
}

export function writeChapters(language, topic, chapters) {
  const dir = path.join(translationsDir, language, 'chapters')
  fs.mkdirSync(dir, { recursive: true })
  fs.writeFileSync(
    path.join(dir, `${topic}.yaml`),
    `# Translated chapters of guides/${topic}.yaml. Licence: CC BY-SA 4.0. Format: see scripts/chapters.mjs.\n` +
      yaml.dump({ topic, language, chapters }, { lineWidth: 100, noRefs: true }),
  )
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.join(root, 'scripts', 'chapters.mjs')) {
  const [command, language, topic, ...picked] = process.argv.slice(2)
  const guides = loadGuides().map(g => g.doc).filter(isFull)
  const files = loadChapters()
  const update = (lang, guide, wanted) => {
    const old = files.find(f => f.language === lang && f.topic === guide.topic)?.doc?.chapters ?? []
    // In the order of the guide, whatever order they were added in.
    const entries = chaptersOf(guide)
      .filter(c => wanted.has(c.id) || old.some(x => x.id === c.id))
      .map(c => syncEntry(c, old.find(x => x.id === c.id), lang))
    writeChapters(lang, guide.topic, entries)
    const empty = entries.flatMap(e => e.strings).filter(s => !s[lang]).length
    console.log(`${lang}/${guide.topic}: ${entries.length} chapter(s), ${empty} string(s) to translate`)
  }
  if (command === 'sync') {
    for (const f of files) { const g = guides.find(x => x.topic === f.topic); if (g) update(f.language, g, new Set()) }
  } else if (command === 'start' && LANGUAGES.includes(language) && guides.some(g => g.topic === topic)) {
    const guide = guides.find(g => g.topic === topic)
    const ids = chaptersOf(guide).map(c => c.id)
    const unknown = picked.filter(id => !ids.includes(id))
    if (unknown.length) { console.error(`No chapter called ${unknown.join(', ')}. Chapters: ${ids.join(', ')}`); process.exit(1) }
    update(language, guide, new Set(picked.length ? picked : ids))
  } else {
    console.error(`Usage: chapters.mjs start <${LANGUAGES.join('|')}> <full guide> [chapter ...]\n       chapters.mjs sync`)
    process.exit(1)
  }
}
