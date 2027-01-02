// Checks every guide against the rules in README.md. Needs no network.
// Usage: node scripts/validate.mjs [--today YYYY-MM-DD]
import { loadGuides, loadSources, sourceFor, addDays, MAX_DAYS } from './lib.mjs'
import { checkChapters, loadChapters } from './chapters.mjs'
import { checkFull, citedClaims, isFull } from './full.mjs'
import { checkTranslations, loadTranslations } from './translations.mjs'

const arg = process.argv.indexOf('--today')
const today = arg > 0 ? process.argv[arg + 1] : new Date().toISOString().slice(0, 10)
const sources = loadSources()
const errors = []
const notes = []
const isDate = s => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(Date.parse(s))
const isMonth = s => typeof s === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(s)

for (const { file, doc: g } of loadGuides()) {
  const err = m => errors.push(`${file}: ${m}`)
  for (const k of ['topic', 'path', 'name', 'title', 'checked', 'intro', 'start_here', 'claims']) if (g?.[k] == null) err(`missing "${k}"`)
  if (!g?.claims) continue
  if (file !== `guides/${g.topic}.yaml`) err(`file name must be guides/${g.topic}.yaml`)
  if (!/^\/topics\/[a-z0-9-]+\/[a-z0-9-]+$/.test(g.path) || !g.path.endsWith(`/${g.topic}`)) err(`path "${g.path}" must be /topics/<parent>/${g.topic}`)

  const claims = g.claims
  const used = (ids, where) => {
    for (const id of ids ?? []) {
      if (!claims[id]) err(`${where} cites unknown claim ${id}`)
      else if (claims[id].status !== 'verified') err(`${where} cites ${id}, which is ${claims[id].status} and may not be shown`)
    }
  }

  for (const [id, c] of Object.entries(claims)) {
    const where = `claim ${id}`
    if (!id.startsWith(`${id.split('.')[0]}.`) || !/^[a-z0-9]+\.(def|hist|cur)\.\d{2}$/.test(id)) err(`${where}: id must look like xx.def.01, xx.hist.01 or xx.cur.01`)
    if (!MAX_DAYS[c.type]) err(`${where}: type must be definition, history or current`)
    if (!c.text) err(`${where}: missing text`)
    if (c.status === 'held') { if (!c.reason) err(`${where}: a held claim needs a reason`); continue }
    if (c.status !== 'verified' && c.status !== 'pending') err(`${where}: status must be verified, pending or held`)
    const url = c.source?.url
    if (!url) { err(`${where}: missing source.url`); continue }
    const src = sourceFor(url, sources)
    if (!src) err(`${where}: ${url} is not on the source list (sources.yaml)`)
    else if (c.type === 'current' && src.tier !== 1) err(`${where}: a current claim needs a tier 1 source`)
    if (url.startsWith('https://github.com/') && !/\/blob\/[0-9a-f]{7,40}\//.test(url)) err(`${where}: GitHub sources must be pinned to a commit (/blob/<sha>/)`)
    for (const u of c.source?.also ?? []) if (!sourceFor(u, sources)) err(`${where}: ${u} is not on the source list`)
    if (!c.source?.passage) err(`${where}: missing source.passage`)
    for (const k of ['checked', 'next_review']) if (!isDate(c[k])) err(`${where}: ${k} must be YYYY-MM-DD`)
    if (isDate(c.checked) && isDate(c.next_review) && MAX_DAYS[c.type] && c.next_review > addDays(c.checked, MAX_DAYS[c.type]))
      err(`${where}: next_review is more than ${MAX_DAYS[c.type]} days after checked`)
    if (c.type === 'current' && !isDate(c.as_of)) err(`${where}: a current claim needs as_of`)
    if (isDate(c.next_review) && c.next_review <= today) notes.push(`${file}: ${id} is past its review date (${c.next_review}); the site hides it until it is checked again`)
  }

  g.intro?.forEach((p, i) => { if (!p.text) err(`intro ${i + 1}: missing text`); used(p.claims, `intro ${i + 1}`) })
  const slugs = new Set()
  g.start_here?.forEach((t, i) => {
    const where = `start_here ${i + 1}`
    for (const k of ['talk', 'title', 'speaker', 'event', 'recorded', 'why', 'note']) if (!t[k]) err(`${where}: missing ${k}`)
    if (slugs.has(t.talk)) err(`${where}: talk ${t.talk} is listed twice`)
    slugs.add(t.talk)
    const month = t.recorded_precision === 'month'
    if (month ? !isMonth(t.recorded) : !isDate(t.recorded)) err(`${where}: recorded must be ${month ? 'YYYY-MM' : 'YYYY-MM-DD'}`)
    if (!Array.isArray(t.moments) || !t.moments.length) err(`${where}: needs at least one moment`)
    for (const m of t.moments ?? []) if (!Number.isInteger(m.at) || m.at < 0 || !m.label) err(`${where}: each moment needs at (seconds) and label`)
    used(t.note_depends_on, where)
  })
  g.timeline?.forEach((e, i) => {
    if (e.date !== null && !isDate(e.date)) err(`timeline ${i + 1}: date must be YYYY-MM-DD or null`)
    if (!e.claims?.length) err(`timeline ${i + 1}: every milestone needs a claim`)
    used(e.claims, `timeline ${i + 1}`)
  })
  if (g.parts != null) {
    checkFull(g, err, used)
    if (isFull(g) && !errors.length) {
      const cited = citedClaims(g)
      for (const [id, c] of Object.entries(claims)) if (c.status === 'verified' && !cited.has(id)) notes.push(`${file}: nothing in the guide cites ${id}`)
    }
  }
  // Search title and description: optional, short enough for a results page,
  // and resting only on verified claims that never expire, so the snippet
  // cannot outlive the facts it summarises.
  if (g.seo != null) {
    const seo = g.seo
    const len = (v) => (typeof v === 'string' ? [...v].length : -1)
    if (len(seo.title) < 30 || len(seo.title) > 60) err('seo: title must be 30 to 60 characters')
    if (len(seo.description) < 70 || len(seo.description) > 160) err('seo: description must be 70 to 160 characters')
    if (!Array.isArray(seo.claims) || !seo.claims.length) err('seo: needs the claims it summarises')
    for (const id of seo.claims ?? []) {
      const c = claims[id]
      if (!c) continue
      if (c.type === 'current') err(`seo: ${id} is a current claim; search text may rest on definition and history claims only`)
      if (c.status !== 'verified') err(`seo: ${id} must be verified`)
    }
    used(seo.claims, 'seo')
  }
  g.status?.forEach((s, i) => {
    if (!s.claims?.length) err(`status ${i + 1}: needs a claim`)
    else if (s.claims.some(id => claims[id] && claims[id].type !== 'current')) err(`status ${i + 1}: status rows cite current claims only`)
    used(s.claims, `status ${i + 1}`)
  })
}

// A translation that no longer matches the English is a note, never an error: a correction must not
// wait for five languages. The outdated string is simply not published.
for (const translated of [checkTranslations(loadTranslations(), loadGuides()), checkChapters(loadChapters(), loadGuides())]) {
  errors.push(...translated.errors)
  notes.push(...translated.notes)
}

for (const n of notes) console.log(`note: ${n}`)
if (errors.length) {
  for (const e of errors) console.error(`error: ${e}`)
  console.error(`\n${errors.length} problem(s).`)
  process.exit(1)
}
console.log('All guides pass.')
