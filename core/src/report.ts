// Everything the page and the CLI show for one scenario.

import { LEVELS, LEVEL_NAME, type Level } from './engine.ts'
import { explore, type Exploration, type Pattern } from './explore.ts'
import { fixes, type Fix } from './fixes.ts'
import { readScenario, type Problem, type Scenario } from './scenario.ts'

export type Summary = 'empty' | 'wrong' | 'stale' | 'retry' | 'safe'

export interface Report {
  scenario: Scenario | null
  problems: Problem[]
  levels: Record<Level, Exploration> | null
  fixes: Fix[]
  /** The result at Read Committed, Postgres's default. */
  summary: Summary
}

export const SUMMARY_TEXT: Record<Summary, string> = {
  empty: 'Write two transactions',
  wrong: 'These transactions can corrupt the data',
  stale: 'A transaction can read something that never was',
  retry: 'The data stays right, if you retry',
  safe: 'Every order gives a correct result',
}

export const PATTERN_TEXT: Record<Pattern, { name: string; what: string }> = {
  'lost-update': { name: 'Lost update', what: 'Two transactions read the same row, and the second write is based on the old value, so it erases the first.' },
  'write-skew': { name: 'Write skew', what: 'Each transaction checks rows that the other one is changing. They write different rows, so nothing collides.' },
  phantom: { name: 'Write skew on new rows', what: 'Each transaction checks which rows exist, and the other one is adding a row that the check would have counted.' },
  'read-skew': { name: 'Read skew', what: 'A transaction reads part of the data before a change and part after it.' },
}

export function analyze(text: string): Report {
  const { scenario, problems } = readScenario(text)
  if (!scenario) return { scenario, problems, levels: null, fixes: [], summary: 'empty' }
  const levels = Object.fromEntries(LEVELS.map((l) => [l, explore(scenario, l)])) as Record<Level, Exploration>
  const c = levels.rc.counts
  return { scenario, problems, levels, fixes: fixes(scenario, levels), summary: c.wrong ? 'wrong' : c.stale ? 'stale' : c.refused ? 'retry' : 'safe' }
}

/** The summary in one sentence, with the count and the first level that stops it. */
export function summaryLine(r: Report): string {
  if (!r.levels) return 'Give a setup and two or three transactions, or open an example.'
  const { rc } = r.levels
  const of = `${rc.total.toLocaleString('en-US')}${rc.capped ? ' tried' : ''} orders`
  const bad = r.summary === 'wrong' ? rc.counts.wrong : r.summary === 'stale' ? rc.counts.stale : rc.counts.refused
  if (r.summary === 'safe') return `All ${of} at Read Committed match running the transactions one at a time.`
  if (r.summary === 'retry') return `${bad} of ${of} at Read Committed end with Postgres stopping a transaction. Run it again and the result is correct.`
  const stops = (['rr', 'ser'] as const).find((l) => r.levels![l].counts.wrong + r.levels![l].counts.stale === 0)
  const refused = stops ? r.levels[stops].counts.refused : 0
  const how = refused ? ` by refusing a transaction in ${refused.toLocaleString('en-US')} of ${r.levels[stops!].total.toLocaleString('en-US')} orders; your code must retry` : ''
  return `${bad} of ${of} at Read Committed give a result that running them one at a time never would.${stops ? ` ${LEVEL_NAME[stops]} stops it${how}.` : ''}`
}
