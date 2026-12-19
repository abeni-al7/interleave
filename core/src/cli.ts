#!/usr/bin/env node
// interleave check scenario.txt [--level rc|rr|ser] [--fail-on wrong|stale|refused|never]
// Runs every order at one level and prints the results; exits 1 when an order goes wrong.

import { readFileSync } from 'node:fs'
import { LEVELS, LEVEL_NAME, type Level } from './engine.ts'
import { replay } from './explore.ts'
import { PATTERN_TEXT, analyze } from './report.ts'

const args = process.argv.slice(2)
const opt = (name: string) => (args.includes(name) ? args[args.indexOf(name) + 1] : undefined)
const file = args[0] === 'check' ? args[1] : undefined
const level = (opt('--level') ?? 'rc') as Level
const failOn = opt('--fail-on') ?? 'stale'
const FAIL: Record<string, ('wrong' | 'stale' | 'refused')[]> = { wrong: ['wrong'], stale: ['wrong', 'stale'], refused: ['wrong', 'stale', 'refused'], never: [] }
if (!file || !LEVELS.includes(level) || !FAIL[failOn]) {
  console.error('usage: interleave check scenario.txt [--level rc|rr|ser] [--fail-on wrong|stale|refused|never]')
  process.exit(2)
}

const r = analyze(readFileSync(file, 'utf8'))
if (!r.scenario || !r.levels) {
  for (const p of r.problems) console.error(`${file}:${p.line}: ${p.message}`)
  process.exit(2)
}
const x = r.levels[level]
const { counts: c } = x
console.log(`${LEVEL_NAME[level]}: ${x.total}${x.capped ? ' (limit reached)' : ''} orders, ${c.wrong} wrong, ${c.stale} with an impossible read, ${c.refused} refused, ${c.same} correct`)
const worst = x.outcomes.find((o) => o.pattern)
if (worst) {
  console.log(`\n${PATTERN_TEXT[worst.pattern!].name}. ${PATTERN_TEXT[worst.pattern!].what}`)
  for (const e of replay(r.scenario, level, worst.picks).events) {
    const tx = r.scenario.txs[e.tx]!
    console.log(`  ${tx.name.padEnd(12)} ${(tx.steps[e.step]?.text ?? 'COMMIT').replace(/\s+/g, ' ')}${e.kind === 'read' ? `  -> ${e.rows.map((row) => Object.values(row).join(', ')).join(' | ') || 'no rows'}` : e.note || e.kind === 'wait' ? `  (${e.note || 'waits'})` : ''}`)
  }
  console.log(`  ends with ${JSON.stringify(worst.state)}`)
  const works = r.fixes.filter((f) => f.works)
  if (works.length) console.log(`\nRepairs that hold over every order: ${works.map((f) => `${f.title}${f.retries ? ' (retry when refused)' : ''}`).join('; ')}.`)
}
process.exit(FAIL[failOn].some((v) => c[v] > 0) ? 1 : 0)
