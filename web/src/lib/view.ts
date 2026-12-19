// The register as plain data: one line per event, a cell per transaction, the lock each one holds, and the data after.

import { missed, replay, type Event, type Exploration, type Level, type Outcome, type Row, type Scenario, type Status, type Value, type Verdict } from '@interleave/core'

export type Lane = 'none' | 'held' | 'waits'

export interface Line {
  n: number
  tx: number
  kind: Event['kind']
  statement: string
  /** What came back or what happened, in words. */
  said: string
  /** The application's own checks that passed right after it. */
  checks: string[]
  /** Changes this read does not include. */
  misses: { n: number; tx: number }[]
  lanes: Lane[]
  /** The committed data, on the commit of a transaction that wrote. */
  data: DataRow[] | null
}

export interface DataRow {
  table: string
  text: string
  changed: boolean
}

export const value = (v: Value): string => (v === null ? 'null' : String(v))
export const rowText = (r: Row): string => `(${Object.values(r).map(value).join(', ')})`

const rowsOf = (state: Record<string, Row[]>) => Object.entries(state).flatMap(([table, rows]) => rows.map((r) => ({ table, text: rowText(r) })))

/** Rows of a state, marking those the one before did not have. */
export function dataRows(state: Record<string, Row[]>, before: Record<string, Row[]> | null): DataRow[] {
  const old = before && rowsOf(before).map((r) => `${r.table} ${r.text}`)
  return rowsOf(state).map((r) => {
    const at = old ? old.indexOf(`${r.table} ${r.text}`) : -1
    if (at >= 0) old!.splice(at, 1)
    return { ...r, changed: old !== null && at < 0 }
  })
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`

function said(e: Event, names: string[]): string {
  const after = e.resumed ? 'the wait ends; ' : ''
  switch (e.kind) {
    case 'read':
      return `${after}returns ${e.rows.length ? e.rows.map((r) => (Object.keys(r).length > 1 ? rowText(r) : value(Object.values(r)[0]!))).join(', ') : 'no rows'}`
    case 'write': {
      if (!e.rows.length) return `${after}matches no row`
      const verb = e.note === 'inserted' ? 'adds' : e.note === 'deleted' ? 'deletes' : 'changes'
      const now = e.note || e.rows.length > 2 ? '' : ` to ${e.rows.map(rowText).join(', ')}`
      return `${after}${verb} ${plural(e.rows.length, 'row')}${now}`
    }
    case 'wait':
      return `waits for ${e.waitsFor.map((i) => names[i]).join(' and ')}`
    case 'commit':
      return 'commits'
    case 'declined':
      return 'the check fails, so it rolls back'
    case 'refused':
      return `Postgres refuses: ${e.note}`
    case 'failed':
      return `fails: ${e.note}`
  }
}

const tidy = (s: string) => s.replace(/\s+/g, ' ')

export function register(s: Scenario, level: Level, picks: number[]): Line[] {
  const { world, events } = replay(s, level, picks)
  const names = s.txs.map((t) => t.name)
  const gaps = missed(s, level, world)
  const lanes: Lane[] = s.txs.map(() => 'none')
  let before: Record<string, Row[]> = s.rows
  return events.map((e, at) => {
    const steps = s.txs[e.tx]!.steps
    const step = steps[e.step]
    const locks = e.kind === 'write' ? e.rows.length > 0 : e.kind === 'read' && step?.k === 'sql' && step.sql.k === 'select' && step.sql.lock !== null && e.rows.length > 0
    if (e.kind === 'wait') lanes[e.tx] = 'waits'
    else if (locks) lanes[e.tx] = 'held'
    else if (e.resumed && lanes[e.tx] === 'waits') lanes[e.tx] = 'none'
    const shown = lanes.slice()
    if (['commit', 'declined', 'refused', 'failed'].includes(e.kind)) lanes[e.tx] = 'none'

    const checks: string[] = []
    if (e.kind === 'read' || e.kind === 'write') {
      const next = events.find((x, n) => n > at && x.tx === e.tx)
      for (let k = e.step + 1; steps[k]?.k === 'require' && (next === undefined || k < next.step); k++) checks.push(tidy(steps[k]!.text))
    }
    const wrote = events.some((x, n) => n < at && x.tx === e.tx && x.kind === 'write' && x.rows.length > 0)
    const data = e.kind === 'commit' && wrote ? dataRows(e.committed, before) : null
    if (data) before = e.committed
    return {
      n: at + 1,
      tx: e.tx,
      kind: e.kind,
      statement: e.kind === 'commit' ? 'COMMIT' : step ? tidy(step.text) : 'COMMIT',
      said: said(e, names),
      checks,
      misses: gaps.filter((g) => g.read === at).map((g) => ({ n: g.write + 1, tx: events[g.write]!.tx })),
      lanes: shown,
      data,
    }
  })
}

export const VERDICT_WORD: Record<Verdict, string> = { wrong: 'Wrong data', stale: 'Impossible read', refused: 'Refused, retry', same: 'Correct' }

const STATUS_WORD: Record<Exclude<Status, 'running'>, string> = { committed: 'commits', declined: 'declines', failed: 'fails', refused: 'is refused' }

/** "phone and laptop commit", "phone commits, laptop is refused". */
export function endingText(o: Pick<Outcome, 'statuses'>, names: string[]): string {
  if (o.statuses.every((x) => x === 'committed')) return names.length === 2 ? 'both commit' : 'all commit'
  return o.statuses.map((x, i) => `${names[i]} ${STATUS_WORD[x as Exclude<Status, 'running'>]}`).join(', ')
}

/** Why this ending cannot come from running the transactions one at a time. */
export function whyWrong(o: Outcome, serial: Pick<Outcome, 'state' | 'statuses'>[], names: string[]): string {
  const same = serial.filter((x) => JSON.stringify(dataRows(x.state, o.state).map((r) => r.changed)) === JSON.stringify(dataRows(o.state, x.state).map((r) => r.changed)) && !dataRows(o.state, x.state).some((r) => r.changed))
  if (!same.length) return 'One at a time, the data never ends like this.'
  if (o.verdict === 'stale') return 'The data is right, but a transaction read values that no run one at a time would show it.'
  return `One at a time, this data only comes when ${[...new Set(same.map((x) => endingText(x, names)))].join(', or when ')}. Here ${endingText(o, names)}.`
}

export const count = (n: number) => n.toLocaleString('en-US')

export const VERDICTS: Verdict[] = ['wrong', 'stale', 'refused', 'same']

/** "12 wrong, 2 correct" for a level. */
export function countsText(x: Exploration): string {
  const word: Record<Verdict, string> = { wrong: 'wrong', stale: 'with an impossible read', refused: 'refused', same: 'correct' }
  return VERDICTS.filter((v) => x.counts[v]).map((v) => `${count(x.counts[v])} ${word[v]}`).join(', ')
}

/** Scrolls below the sticky header, and without animation for readers who ask for less motion. */
export function scrollToElement(el: Element | null | undefined, block: ScrollLogicalPosition): void {
  el?.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block })
}
