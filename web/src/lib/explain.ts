// The Explain prompt: the transactions, the order on the page line by line, and the repairs that hold.

import { LEVEL_NAME, PATTERN_TEXT, summaryLine, type Level, type Outcome, type Report } from '@interleave/core'
import { VERDICT_WORD, rowText, type Line } from './view.ts'

export function buildPrompt(r: Report, level: Level, ending: Outcome, lines: Line[]): string {
  const s = r.scenario!
  const out = ['You are helping an engineer understand a race between Postgres transactions.', summaryLine(r), '', 'Transactions:']
  for (const tx of s.txs) out.push(`${tx.name}: ${tx.steps.map((x) => `${x.text.replace(/\s+/g, ' ')};`).join(' ')} COMMIT;`)
  out.push('', `One order at ${LEVEL_NAME[level]} (L number, transaction, statement, what happened):`)
  for (const l of lines) out.push(`L${l.n} ${s.txs[l.tx]!.name}: ${l.statement} -> ${l.said}${l.misses.map((m) => ` (does not include the change ${m.when === 'later' ? 'made later ' : ''}at L${m.n})`).join('')}`)
  out.push(`Ends as: ${VERDICT_WORD[ending.verdict]}${ending.pattern ? `, ${PATTERN_TEXT[ending.pattern].name}` : ''}. Final data: ${Object.entries(ending.state).map(([t, rows]) => `${t} ${rows.map((x) => `(${rowText(x)})`).join(' ')}`).join('; ')}`)
  const holds = r.fixes.filter((f) => f.works)
  if (holds.length) out.push(`Repairs that hold over every order: ${holds.map((f) => `${f.title}${f.retries ? ' (the application must retry when refused)' : ''}`).join('; ')}.`)
  out.push('', 'In plain English, under 160 words:', '1. What happens in this order and which line causes it, citing lines as [L1], [L2].', '2. Which repair to use here and why, choosing only from the list above.', 'Cite only lines that exist. No headings, no bold.')
  return out.join('\n')
}

export function citations(text: string, count: number): { known: number[]; unknown: number[] } {
  const seen = new Set<number>()
  for (const m of text.matchAll(/\bL(\d{1,3})\b/g)) seen.add(Number(m[1]))
  const all = [...seen].sort((a, b) => a - b)
  return { known: all.filter((n) => n >= 1 && n <= count), unknown: all.filter((n) => n < 1 || n > count) }
}
