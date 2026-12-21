// Independent check of claims against their cited sources.
// For each claim it fetches the source, asks a model whether the source supports the claim,
// and requires exact quotes that are then matched against the fetched text. A quote that is
// not in the source, an unclear answer or a declined request all count as a failure.
//
// Usage:
//   node scripts/verify.mjs --changed [base-ref]   claims added or edited since base-ref (default origin/main)
//   node scripts/verify.mjs --due [days]           claims whose review date falls within N days (default 7)
//   node scripts/verify.mjs --all
//   node scripts/verify.mjs aa.cur.01 l1.def.02    named claims
// Needs ANTHROPIC_API_KEY. VERIFY_MODEL picks the model.
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import * as yaml from 'js-yaml'
import Anthropic from '@anthropic-ai/sdk'
import { z } from 'zod'
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod'
import { loadGuides, rawUrl, addDays } from './lib.mjs'

const MODEL = process.env.VERIFY_MODEL || 'claude-opus-5-5'
const args = process.argv.slice(2)
const today = new Date().toISOString().slice(0, 10)

const all = loadGuides().flatMap(({ file, doc }) =>
  Object.entries(doc.claims).map(([id, c]) => ({ id, file, claim: c })))
const checkable = all.filter(x => x.claim.status !== 'held')

function changedSince(base) {
  const changed = []
  for (const { file, doc } of loadGuides()) {
    let before = {}
    try { before = yaml.load(execFileSync('git', ['show', `${base}:${file}`], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }))?.claims ?? {} } catch {}
    for (const [id, c] of Object.entries(doc.claims)) {
      const old = before[id]
      if (!old || old.text !== c.text || JSON.stringify(old.source) !== JSON.stringify(c.source)) changed.push(id)
    }
  }
  return changed
}

let pick
if (args[0] === '--all') pick = checkable
else if (args[0] === '--changed') { const ids = changedSince(args[1] || 'origin/main'); pick = checkable.filter(x => ids.includes(x.id)) }
else if (args[0] === '--due') { const until = addDays(today, Number(args[1] || 7)); pick = checkable.filter(x => x.claim.next_review <= until) }
else pick = checkable.filter(x => args.includes(x.id))

if (!pick.length) { console.log('No claims to check.'); process.exit(0) }

const norm = s => s.normalize('NFKC').replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/\s+/g, ' ').trim().toLowerCase()
const textOf = (body, type) => type.includes('html')
  ? body.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&')
  : body

async function fetchSource(url) {
  const res = await fetch(rawUrl(url), { headers: { 'user-agent': 'ethereumtv-guides-verifier' } })
  if (!res.ok) throw new Error(`${url} answered ${res.status}`)
  return textOf(await res.text(), res.headers.get('content-type') || '')
}

const Verdict = z.object({
  verdict: z.enum(['supported', 'not_supported', 'unclear']),
  quotes: z.array(z.string()).describe('Exact passages copied character for character from the sources that support each part of the claim. Empty if not supported.'),
  reason: z.string().describe('One or two sentences. If not supported, name the part of the claim that the sources do not state.'),
  suggested_text: z.string().describe('If not supported, the closest wording the sources do support. Otherwise empty.'),
})

const SYSTEM = `You check facts for a public reference guide about Ethereum.
You receive one claim and the full text of the sources it cites. Decide whether the sources, and only the sources, support every part of the claim.
- Do not use your own knowledge of Ethereum. If a part of the claim is not stated in the sources, the claim is not supported, even if you believe it is true.
- A claim dated "as of" a day is supported if the sources show that state at the version given.
- Words like "live", "scheduled", "final", "recommended" and "required" must match what the sources say exactly; a recommendation is not a rule and a schedule is not an activation.
- Copy each supporting quote exactly as it appears in the sources, without changing a character. Quotes are checked mechanically.
- Answer "unclear" if the sources are ambiguous or contradict each other.`

const client = new Anthropic()
const results = []
for (const { id, file, claim } of pick) {
  const urls = [claim.source.url, ...(claim.source.also ?? [])]
  let r
  try {
    const texts = await Promise.all(urls.map(fetchSource))
    const user = [
      `Claim (${claim.type}${claim.as_of ? `, as of ${claim.as_of}` : ''}): ${claim.text}`,
      ...texts.map((t, i) => `<source url="${urls[i]}">\n${t}\n</source>`),
    ].join('\n\n')
    const res = await client.messages.parse({
      model: MODEL,
      max_tokens: 16000,
      output_config: { effort: 'high', format: zodOutputFormat(Verdict) },
      system: SYSTEM,
      messages: [{ role: 'user', content: user }],
    })
    if (res.stop_reason === 'refusal' || !res.parsed_output) throw new Error(`no verdict (stop reason ${res.stop_reason})`)
    const v = res.parsed_output
    const corpus = norm(texts.join('\n'))
    const missing = v.quotes.filter(q => !corpus.includes(norm(q)))
    const pass = v.verdict === 'supported' && v.quotes.length > 0 && missing.length === 0
    r = { id, file, pass, verdict: v.verdict, reason: missing.length ? `quote not found in source: "${missing[0]}"` : v.reason, quotes: v.quotes, suggested_text: v.suggested_text }
  } catch (e) {
    r = { id, file, pass: false, verdict: 'error', reason: String(e.message || e) }
  }
  results.push(r)
  console.log(`${r.pass ? 'PASS' : 'FAIL'}  ${id}  ${r.pass ? '' : r.reason}`)
}

const lines = [`| Claim | Result | Detail |`, `|---|---|---|`,
  ...results.map(r => `| ${r.id} | ${r.pass ? 'pass' : 'fail'} | ${(r.pass ? r.quotes.map(q => `“${q}”`).join(' ') : `${r.reason}${r.suggested_text ? ` Suggested: ${r.suggested_text}` : ''}`).replace(/\|/g, '\\|').replace(/\n/g, ' ')} |`)]
if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, `### Source check\n\n${lines.join('\n')}\n`)
fs.writeFileSync('verify-report.json', JSON.stringify({ date: today, results }, null, 1))
const failed = results.filter(r => !r.pass).length
console.log(`\n${results.length - failed} of ${results.length} claims pass.`)
process.exit(failed ? 1 : 0)
