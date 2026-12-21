import fs from 'node:fs'
import path from 'node:path'
import * as yaml from 'js-yaml'

export const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..')

export function loadGuides() {
  const dir = path.join(root, 'guides')
  return fs.readdirSync(dir).filter(f => f.endsWith('.yaml')).sort().map(f => ({
    file: `guides/${f}`,
    doc: yaml.load(fs.readFileSync(path.join(dir, f), 'utf8')),
  }))
}

export function loadSources() {
  const s = yaml.load(fs.readFileSync(path.join(root, 'sources.yaml'), 'utf8'))
  return [...s.tier1.map(x => ({ ...x, tier: 1 })), ...s.tier2.map(x => ({ ...x, tier: 2 }))]
}

export function sourceFor(url, sources) {
  return sources.find(s => s.prefixes.some(p => url.startsWith(p))) ?? null
}

// A GitHub file link pinned to a commit, turned into its raw form.
export function rawUrl(url) {
  const m = url.match(/^https:\/\/github\.com\/([^/]+)\/([^/]+)\/blob\/([^/]+)\/(.+)$/)
  return m ? `https://raw.githubusercontent.com/${m[1]}/${m[2]}/${m[3]}/${m[4]}` : url
}

export const addDays = (iso, n) => {
  const d = new Date(`${iso}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}

export const MAX_DAYS = { current: 30, definition: 180, history: 180 }
