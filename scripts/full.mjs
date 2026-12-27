// Full guides. A guide with "parts" has a page of its own: chapters that get harder as they go,
// each built from a few kinds of block. The topic page keeps the introduction, one box per part and
// the recommended talks. A guide without "parts" is a short guide and nothing here applies to it.

export const BLOCKS = ['p', 'formula', 'code', 'table', 'steps', 'qa', 'quote', 'widget']
export const LEVELS = 3
const WORDS_PER_MINUTE = 220
const ID = /^[a-z0-9]+(-[a-z0-9]+)*$/

export const isFull = g => Array.isArray(g?.parts)
export const kindOf = block => BLOCKS.filter(k => block?.[k] != null)
export const chaptersOf = g => (g.parts ?? []).flatMap(p => p.chapters ?? [])

/** Every claim id a block cites, with those of its steps or questions. */
export const blockClaims = b => [
  ...(b.claims ?? []),
  ...[...(Array.isArray(b.steps) ? b.steps : []), ...(Array.isArray(b.qa) ? b.qa : [])].flatMap(x => x.claims ?? []),
]

/** The claims the topic page needs: the introduction, the talks and the two lists. */
const shortClaims = g => new Set([
  ...(g.intro ?? []).flatMap(x => x.claims ?? []),
  ...(g.start_here ?? []).flatMap(x => x.note_depends_on ?? []),
  ...(g.timeline ?? []).flatMap(x => x.claims ?? []),
  ...(g.status ?? []).flatMap(x => x.claims ?? []),
])

export const citedClaims = g => new Set([...shortClaims(g), ...(g.seo?.claims ?? []), ...chaptersOf(g).flatMap(c => (c.blocks ?? []).flatMap(blockClaims))])

/** The words a reader reads in a block; code and tables are looked at, not read. */
const readText = b => [
  b.p, b.caption, b.quote?.text,
  ...(b.steps ?? []).flatMap(s => [s.t, s.d]),
  ...(b.qa ?? []).flatMap(s => [s.q, s.a]),
].filter(Boolean).join(' ')

export function minutesOf(part) {
  const text = part.chapters.map(c => [c.title, c.takeaway, ...c.blocks.map(readText)].join(' ')).join(' ')
  return Math.max(1, Math.round(text.split(/\s+/).filter(Boolean).length / WORDS_PER_MINUTE))
}

/**
 * What the topic page reads: the guide without its chapters, with one line per part ("levels") and
 * only the claims that page shows. A short guide comes back as it is.
 */
export function shortGuide(g) {
  if (!isFull(g)) return g
  // The search title and description belong to the guide's own page; the topic page keeps its own.
  const { parts, limits, seo, claims, ...rest } = g
  const keep = shortClaims(g)
  return {
    ...rest,
    levels: parts.map(p => ({
      id: p.id, name: p.name, for: p.for, action: p.action, chapters: p.chapters.length, minutes: minutesOf(p),
    })),
    claims: Object.fromEntries(Object.entries(claims).filter(([id]) => keep.has(id))),
  }
}

/** Checks the parts of a full guide. `err` takes a message, `used` the claim ids and a place. */
export function checkFull(g, err, used) {
  if (!Array.isArray(g.parts) || g.parts.length !== LEVELS) { err(`parts: a full guide has ${LEVELS} parts, from simple to hard`); return }
  const ids = new Set()
  const takeId = (id, where) => {
    if (!ID.test(id ?? '')) err(`${where}: id must be lower-case words joined by hyphens`)
    if (ids.has(id)) err(`${where}: id "${id}" is used twice`)
    ids.add(id)
  }
  const anchors = []
  const prose = (text, where) => {
    if (typeof text !== 'string' || !text.trim()) { err(`${where}: missing text`); return }
    if (/[\u2013\u2014]/.test(text)) err(`${where}: no en or em dashes; use a comma, a full stop or "to"`)
    for (const m of text.matchAll(/\]\(([^)]*)\)/g)) {
      if (m[1].startsWith('#')) anchors.push([m[1].slice(1), where])
      else if (!m[1].startsWith('https://')) err(`${where}: a link must start with https:// or #`)
    }
  }
  const recording = (t, where) => {
    if (!t?.talk || !Number.isInteger(t.at) || t.at < 0 || !t.who) err(`${where}: a talk needs talk, at (seconds) and who`)
  }
  g.parts.forEach((p, i) => {
    const at = `part ${i + 1}`
    takeId(p.id, at)
    for (const k of ['name', 'line', 'for', 'action']) prose(p[k], `${at}: ${k}`)
    if (!p.chapters?.length) { err(`${at}: needs chapters`); return }
    p.chapters.forEach(c => {
      const where = `chapter ${c.id}`
      takeId(c.id, where)
      prose(c.title, `${where}: title`)
      prose(c.takeaway, `${where}: takeaway`)
      if (!c.blocks?.length) { err(`${where}: needs blocks`); return }
      c.blocks.forEach((b, n) => {
        const here = `${where}, block ${n + 1}`
        const kinds = kindOf(b)
        if (kinds.length !== 1) { err(`${here}: must be exactly one of ${BLOCKS.join(', ')}`); return }
        const [kind] = kinds
        if (kind === 'p' || kind === 'formula') prose(b[kind], here)
        if (kind === 'code' || kind === 'widget') { if (typeof b[kind] !== 'string') err(`${here}: ${kind} must be text`); prose(b.caption, `${here}: caption`) }
        if (kind === 'steps') { if (!b.steps.length) err(`${here}: needs steps`); b.steps.forEach(s => { prose(s.t, `${here}: t`); prose(s.d, `${here}: d`) }) }
        if (kind === 'qa') { if (!b.qa.length) err(`${here}: needs questions`); b.qa.forEach(s => { prose(s.q, `${here}: q`); prose(s.a, `${here}: a`) }) }
        if (kind === 'quote') { prose(b.quote.text, here); recording(b.quote, here); if (!b.quote.where) err(`${here}: a quote needs where`) }
        if (kind === 'table') {
          const { head, rows } = b.table
          if (!head?.length || !rows?.length) err(`${here}: a table needs head and rows`)
          else if (rows.some(r => r.length !== head.length)) err(`${here}: every row needs ${head.length} cells`)
          if (rows?.some(r => r.some(x => typeof x !== 'string'))) err(`${here}: write every cell as text, in quotes`)
        }
        if (b.caption != null && kind === 'table') prose(b.caption, `${here}: caption`)
        if (b.calc != null) prose(b.calc, `${here}: calc`)
        if (b.source_talk) recording(b.source_talk, here)
        used(blockClaims(b), here)
      })
    })
  })
  for (const [id, where] of anchors) if (!ids.has(id)) err(`${where}: links to #${id}, which is no chapter or part`)
  if (g.limits != null) prose(g.limits, 'limits')
}
