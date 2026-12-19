// The register as plain data: one line per event, a cell per transaction, the lock each one holds, and the data after.

import { advance, missed, start, type Event, type Exploration, type Level, type Outcome, type Row, type Scenario, type SerialEnd, type Status, type Value, type Verdict } from '@interleave/core'

export interface Lane {
  held: boolean
  waits: boolean
}

export interface Line {
  n: number
  tx: number
  kind: Event['kind']
  statement: string
  /** What came back or what happened, in words. */
  said: string
  /** The application's own checks that passed right after it. */
  checks: string[]
  /** Changes this read does not include: made later, made but not committed, or committed and still not seen. */
  misses: { n: number; tx: number; when: 'later' | 'open' | 'done' }[]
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

function said(e: Event, names: string[], holds: boolean): string {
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
      return `waits for ${e.waitsFor.map((i) => names[i]).join(' and ')}${holds ? ', still holding its own row lock' : ''}`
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

export function register(s: Scenario, level: Level, { picks, pattern }: Pick<Outcome, 'picks' | 'pattern'>): Line[] {
  const names = s.txs.map((t) => t.name)
  const world = start(s, true)
  const { events } = world
  const lanes: Lane[][] = []
  let last = names.map((): Lane => ({ held: false, waits: false }))
  for (const pick of picks) {
    advance(world, s, level, pick)
    const after = world.txs.map((t, i): Lane => ({ held: world.tuples.some((x) => x.exclusive === i || x.share.includes(i)), waits: t.status === 'running' && t.waitsFor.length > 0 }))
    while (lanes.length < events.length) {
      const e = events[lanes.length]!
      // A wait that closes a deadlock writes two lines at once; the first shows both transactions still waiting.
      const now = lanes.length < events.length - 1 ? last.map((x, i) => (i === e.tx ? { ...x, waits: e.kind === 'wait' } : x)) : after
      // A transaction that ends on this line held its locks until then.
      lanes.push(now.map((x, i) => (i === e.tx && last[i]!.held ? { ...x, held: true } : x)))
      last = now
    }
  }
  const commitAt = names.map((_, i) => events.findIndex((e) => e.tx === i && e.kind === 'commit'))
  // In a lost update the harm is the write made from an old value; a read that was right when its transaction committed is not part of it.
  const gaps = missed(s, level, world).filter((g) => pattern !== 'lost-update' || g.write < commitAt[events[g.read]!.tx]!)
  let before: Record<string, Row[]> = s.rows
  return events.map((e, at) => {
    const steps = s.txs[e.tx]!.steps
    const step = steps[e.step]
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
      said: said(e, names, lanes[at]![e.tx]!.held),
      checks,
      misses: gaps.filter((g) => g.read === at).map((g) => ({ n: g.write + 1, tx: events[g.write]!.tx, when: g.write > at ? 'later' : commitAt[events[g.write]!.tx]! > at ? 'open' : 'done' })),
      lanes: lanes[at]!,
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

/** "reads 100, then 150". */
const readsText = (name: string, reads: Value[][]) => `${name} reads ${reads.map((r) => (r.length > 1 ? `(${r.map(value).join(', ')})` : value(r[0]!))).join(', then ') || 'nothing'}`

/** What the transactions read whose reads differ from order to order; empty when the reads are not the point. */
export function readsShown(o: Outcome, reads: Value[][][], serial: SerialEnd[], names: string[], own: Value[][][]): string {
  if (o.verdict !== 'stale') return ''
  return names.flatMap((n, i) => (serial.some((x) => JSON.stringify(x.reads[i]) === JSON.stringify(own[i])) ? [] : [readsText(n, reads[i]!)])).join('; ')
}

/** Why this ending cannot come from running the transactions one at a time. */
export function whyWrong(o: Outcome, serial: SerialEnd[], names: string[]): string {
  if (o.verdict === 'stale') return 'The data is right, but a transaction read values that it could never read running one at a time.'
  const rows = (state: Record<string, Row[]>) => JSON.stringify(dataRows(state, null).map((r) => `${r.table} ${r.text}`).sort())
  const same = serial.filter((x) => rows(x.state) === rows(o.state))
  if (!same.length) return 'One at a time, the data never ends like this.'
  const others = new Set(same.map((x) => x.statuses.filter((y) => y !== 'committed').join()))
  const only = others.size === 1 ? [...others][0]! : ''
  if (only && !only.includes(',')) return `The data looks the same, but here ${endingText(o, names)}. One at a time, one of them always ${STATUS_WORD[only as Exclude<Status, 'running'>]}.`
  return `The data looks the same, but here ${endingText(o, names)}. One at a time it needs a different ending: ${[...new Set(same.map((x) => endingText(x, names)))].join('; or ')}.`
}

/** What an order that Postgres stopped means for the application. */
export function refusedText(lines: Line[], names: string[]): string {
  const stops = lines.filter((l) => l.kind === 'refused')
  return `Postgres stopped ${stops.map((l) => `${names[l.tx]} at line ${l.n}`).join(' and ')}. Nothing it did was saved. Run it again and the result is correct.`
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
