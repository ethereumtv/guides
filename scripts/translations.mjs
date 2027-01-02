// Translated guides. English is the only source: a translation file is a list of English strings
// from one guide, each beside its translation. When the English changes, the site keeps the
// translation it already shows until a new one is merged, and the "translations" workflow opens an
// issue that lists what is waiting.
//
// Usage: node scripts/translations.mjs [language ...]
//   Brings the files of each language (default: all) in line with the guides: adds every missing
//   string with an empty translation, and drops strings the guide no longer uses.
//        node scripts/translations.mjs --waiting
//   Changes nothing. Prints, as Markdown, every string that waits for a translation.
import fs from 'node:fs'
import path from 'node:path'
import * as yaml from 'js-yaml'
import { loadGuides, root } from './lib.mjs'

// The site's language codes.
export const LANGUAGES = ['fr', 'es', 'pt-BR', 'hi', 'ar']
export const translationsDir = path.join(root, 'guides', 'translations')

export const norm = s => String(s).normalize('NFC').replace(/\s+/g, ' ').trim()

/** Every reader-facing string of a guide that must be translated, in reading order. */
export function requiredStrings(g) {
  return unique([
    g.name,
    g.title,
    ...(g.seo ? [g.seo.title, g.seo.description] : []),
    ...(g.intro ?? []).map(p => p.text),
    ...(g.start_here ?? []).flatMap(t => [t.title, t.why, ...(t.moments ?? []).map(m => m.label), t.note]),
    ...(g.timeline ?? []).map(t => t.text),
    ...(g.status ?? []).flatMap(s => [s.what, s.status, s.text]),
    // A full guide: its three parts, which the topic page links to. Its chapters are in chapters.mjs.
    ...(g.parts ?? g.levels ?? []).flatMap(p => [p.name, p.line, p.for, p.action]),
    g.limits,
  ])
}

/** Names: shown as they are unless a translation is given ("... and others"). */
export function optionalStrings(g) {
  return unique([
    ...(g.start_here ?? []).flatMap(t => [t.speaker, t.event]),
    ...(g.status ?? []).map(s => s.name),
  ])
}

// Translations keep their non-breaking spaces (French punctuation, digit groups); only plain ones fold.
export const tidy = s => String(s).normalize('NFC').replace(/[ \t\r\n]+/g, ' ').replace(/^ | $/g, '')

const unique = list => [...new Set(list.filter(Boolean).map(norm))]

export function loadTranslations() {
  if (!fs.existsSync(translationsDir)) return []
  return fs.readdirSync(translationsDir, { withFileTypes: true })
    .filter(d => d.isDirectory())
    .flatMap(d => fs.readdirSync(path.join(translationsDir, d.name)).filter(f => f.endsWith('.yaml')).sort().map(f => ({
      file: `guides/translations/${d.name}/${f}`,
      language: d.name,
      topic: f.replace(/\.yaml$/, ''),
      doc: yaml.load(fs.readFileSync(path.join(translationsDir, d.name, f), 'utf8')),
    })))
}

export function tableOf(doc) {
  const table = new Map()
  for (const s of doc?.strings ?? []) if (s?.en && s[doc.language]) table.set(norm(s.en), tidy(s[doc.language]))
  return table
}

/**
 * The guide in another language, or null when its name or title was never translated.
 *
 * `previous` is this guide as now published in that language. Where the English has changed and no
 * new translation is merged yet, the text already on the page stays. A row that was never
 * translated is left out. Claims, sources, dates and links are the English guide's own, so review
 * dates and held claims work as they do there.
 */
export function localizeGuide(g, table, previous = null) {
  const tr = s => table.get(norm(s))
  const name = s => tr(s) ?? s
  const guideName = tr(g.name) ?? previous?.name
  const title = tr(g.title) ?? previous?.title
  if (!guideName || !title) return null
  const { seo, levels, ...rest } = g
  // The boxes that lead to the chapters, once all of them are translated.
  const boxes = levels?.map(l => {
    const old = previous?.levels?.find(x => x.id === l.id)
    return { ...l, name: tr(l.name) ?? old?.name, for: tr(l.for) ?? old?.for, action: tr(l.action) ?? old?.action }
  })
  const seoTitle = seo && (tr(seo.title) ?? previous?.seo?.title)
  const seoDescription = seo && (tr(seo.description) ?? previous?.seo?.description)
  return {
    ...rest,
    name: guideName,
    title,
    ...(boxes?.every(l => l.name && l.for && l.action) ? { levels: boxes } : {}),
    ...(seoTitle && seoDescription ? { seo: { ...seo, title: seoTitle, description: seoDescription } } : {}),
    intro: keepRows(g.intro, previous?.intro, {
      text: p => p.text,
      keys: [claimsKey],
      build: (p, old) => complete({ ...p, text: tr(p.text) ?? old?.text }, ['text']),
    }),
    start_here: keepRows(g.start_here, previous?.start_here, {
      text: t => t.why,
      keys: [t => t.talk],
      build: (t, old) => {
        const moments = (t.moments ?? []).map(m => ({
          ...m,
          label: tr(m.label) ?? old?.moments?.find(x => x.at === m.at)?.label,
        }))
        const row = {
          ...t,
          title: tr(t.title) ?? old?.title,
          speaker: name(t.speaker),
          event: name(t.event),
          why: tr(t.why) ?? old?.why,
          // A moment that is new in English waits for its label; the talk itself stays.
          moments: old ? moments.filter(m => m.label) : moments,
          note: tr(t.note) ?? old?.note,
        }
        return row.moments.every(m => m.label) ? complete(row, ['title', 'why', 'note']) : null
      },
    }),
    timeline: keepRows(g.timeline, previous?.timeline, {
      text: t => t.text,
      keys: [t => `${t.date} ${claimsKey(t)}`, claimsKey, t => t.date],
      build: (t, old) => complete({ ...t, text: tr(t.text) ?? old?.text }, ['text']),
    }),
    status: keepRows(g.status, previous?.status, {
      text: s => s.text,
      keys: [s => `${s.link} ${claimsKey(s)}`, s => s.link, claimsKey],
      build: (s, old) => complete({
        ...s,
        name: name(s.name),
        what: tr(s.what) ?? old?.what,
        status: tr(s.status) ?? old?.status,
        // The site colours a status by its English word, so the colour follows the word shown.
        status_en: tr(s.status) ? s.status : old?.status_en,
        text: tr(s.text) ?? old?.text,
      }, ['what', 'status', 'text']),
    }),
  }

  /** Each row built from its translation, falling back on the published row it replaces. */
  function keepRows(rows = [], published = [], { text, keys, build }) {
    // A published row whose text another row still uses is not a candidate, or it would show twice.
    const used = new Set(rows.map(r => tr(text(r))).filter(Boolean))
    const free = published.filter(r => !used.has(text(r)))
    return rows.flatMap(r => {
      const own = published.find(x => tr(text(r)) && text(x) === tr(text(r)))
      let old = own
      for (const key of old ? [] : keys) {
        const i = free.findIndex(x => key(x) && key(x) === key(r))
        if (i >= 0) { [old] = free.splice(i, 1); break }
      }
      const row = build(r, old)
      return row ? [row] : []
    })
  }
}

const claimsKey = r => (r.claims ?? []).join(' ')
const complete = (row, fields) => (fields.every(f => row[f]) ? row : null)

/** The published file for one language. `previous` is that file as it is published now. */
export function localizeData(data, language, translations, previous = null) {
  const guides = data.guides.flatMap(g => {
    const t = translations.find(x => x.language === language && x.topic === g.topic)
    const guide = t && localizeGuide(g, tableOf(t.doc), previous?.guides?.find(x => x.topic === g.topic))
    return guide ? [guide] : []
  })
  return { language, source: data.source, guides }
}

/** After a failed run: the same translated text, with the claims as the English file now has them. */
export function carryClaims(previous, data) {
  const byPath = new Map(data.guides.map(g => [g.path, g]))
  return {
    ...previous,
    source: data.source,
    guides: previous.guides.filter(g => byPath.has(g.path)).map(g => ({ ...g, claims: byPath.get(g.path).claims })),
  }
}

// Numbers and standard names must survive translation. Separators inside a number are ignored,
// since languages group digits differently (norm has already made every space a plain one).
const numbers = s => (norm(s).replace(/(?<=\d)(?:[., ](?=\d{3}(?!\d))|,(?=\d{2},\d))/g, '').match(/\d+/g) ?? [])
const standards = s => norm(s).match(/(?:EIP|ERC)-\d+/g) ?? []
export function lostFacts(en, text) {
  const lost = []
  for (const pick of [numbers, standards]) {
    const left = pick(text)
    for (const x of pick(en)) {
      const i = left.indexOf(x)
      if (i < 0) lost.push(x)
      else left.splice(i, 1)
    }
  }
  return [...new Set(lost)]
}

/** Problems that block a merge, and notes for strings that wait for a translation. */
export function checkTranslations(translations, guides) {
  const errors = []
  const notes = []
  for (const { file, language, topic, doc } of translations) {
    const err = m => errors.push(`${file}: ${m}`)
    if (!LANGUAGES.includes(language)) { err(`unknown language "${language}"`); continue }
    const guide = guides.find(g => g.doc?.topic === topic)?.doc
    if (!guide) { err(`no guide called ${topic}`); continue }
    if (doc?.topic !== topic || doc?.language !== language) err('topic and language must match the file path')
    if (!/^\d{4}-\d{2}-\d{2}$/.test(doc?.reviewed ?? '')) err('reviewed must be the date (YYYY-MM-DD) of the independent review')
    if (!Array.isArray(doc?.strings)) { err('missing strings'); continue }
    const seen = new Set()
    for (const s of doc.strings) {
      const en = norm(s?.en ?? '')
      const text = s?.[language]
      const short = en.length > 50 ? `${en.slice(0, 50)}...` : en
      if (!en) { err('an entry has no English'); continue }
      if (seen.has(en)) err(`"${short}" is listed twice`)
      seen.add(en)
      if (typeof text !== 'string' || !text.trim()) { err(`"${short}" has no translation`); continue }
      const lost = lostFacts(en, text)
      if (lost.length) err(`"${short}" lost ${lost.join(', ')}`)
    }
    if (guide.seo) {
      const table = tableOf(doc)
      const len = s => [...(table.get(norm(s)) ?? '')].length
      if (len(guide.seo.title) > 60) err(`seo title is ${len(guide.seo.title)} characters, over 60`)
      if (len(guide.seo.description) > 160) err(`seo description is ${len(guide.seo.description)} characters, over 160`)
    }
    const missing = requiredStrings(guide).filter(s => !seen.has(s))
    if (missing.length) notes.push(`${file}: ${missing.length} string(s) need a new translation; the site keeps the old text until then`)
    const known = new Set([...requiredStrings(guide), ...optionalStrings(guide)])
    const unused = [...seen].filter(s => !known.has(s))
    if (unused.length) notes.push(`${file}: ${unused.length} string(s) are no longer in the guide`)
  }
  return { errors, notes }
}

/** Every string without a translation: [{ language, topic, strings }]. */
export function waiting(guides, translations) {
  return LANGUAGES.flatMap(language => guides.flatMap(({ doc: g }) => {
    const t = translations.find(x => x.language === language && x.topic === g.topic)
    const table = t ? tableOf(t.doc) : new Map()
    const strings = requiredStrings(g).filter(s => !table.has(s))
    return strings.length ? [{ language, topic: g.topic, strings }] : []
  }))
}

/** The same list as Markdown, by guide; empty when every translation is up to date. */
export function waitingReport(list) {
  const topics = unique(list.map(x => x.topic))
  return topics.map(topic => {
    const rows = list.filter(x => x.topic === topic)
    const strings = unique(rows.flatMap(x => x.strings))
    return `### ${topic}\n\n` + strings
      .map(s => `- ${s} (${rows.filter(x => x.strings.includes(s)).map(x => x.language).join(', ')})`)
      .join('\n')
  }).join('\n\n')
}

function sync(languages) {
  const existing = loadTranslations()
  for (const { doc: g } of loadGuides()) for (const language of languages) {
    const old = existing.find(x => x.language === language && x.topic === g.topic)?.doc
    const table = old ? tableOf(old) : new Map()
    const strings = [
      ...requiredStrings(g).map(en => ({ en, [language]: table.get(en) ?? '' })),
      ...optionalStrings(g).filter(en => table.has(en)).map(en => ({ en, [language]: table.get(en) })),
    ]
    writeTranslation(language, g.topic, { reviewed: old?.reviewed ?? '', strings })
    const empty = strings.filter(s => !s[language]).length
    if (empty) console.log(`guides/translations/${language}/${g.topic}.yaml: ${empty} to translate`)
  }
}

export function writeTranslation(language, topic, { reviewed, strings }) {
  fs.mkdirSync(path.join(translationsDir, language), { recursive: true })
  fs.writeFileSync(
    path.join(translationsDir, language, `${topic}.yaml`),
    `# Translation of guides/${topic}.yaml. Licence: CC BY-SA 4.0. Format: see README.md.\n` +
      yaml.dump({ topic, language, reviewed, strings }, { lineWidth: 100, noRefs: true }),
  )
}

async function main(picked) {
  if (picked[0] === '--waiting') {
    // Imported here because chapters.mjs is built on this file.
    const { loadChapters, waitingChapters } = await import('./chapters.mjs')
    const report = waitingReport([
      ...waiting(loadGuides(), loadTranslations()),
      ...waitingChapters(loadGuides(), loadChapters()),
    ])
    if (report) console.log(report)
    return
  }
  const unknown = picked.filter(l => !LANGUAGES.includes(l))
  if (unknown.length) { console.error(`Unknown language: ${unknown.join(', ')}. Use ${LANGUAGES.join(', ')}.`); process.exit(1) }
  sync(picked.length ? picked : LANGUAGES)
}

// Not awaited at the top level: chapters.mjs imports this file, and each would wait for the other.
if (process.argv[1] && path.resolve(process.argv[1]) === path.join(root, 'scripts', 'translations.mjs')) {
  main(process.argv.slice(2)).catch(e => { console.error(e); process.exit(1) })
}
