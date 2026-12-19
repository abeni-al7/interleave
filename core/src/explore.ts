// Runs every order of the transactions' statements and sorts the results by one question:
// could this have happened with the transactions running one at a time?

import { evaluate, print, type Row, type Value } from './expr.ts'
import { advance, finalState, fork, ready, start, type Event, type Level, type Status, type World } from './engine.ts'
import type { Scenario } from './scenario.ts'

/**
 * same: matches a one-at-a-time order. stale: the data matches, but a transaction read something no such order shows.
 * wrong: no such order gives this data. refused: Postgres stopped a transaction and the rest is correct.
 */
export type Verdict = 'same' | 'refused' | 'stale' | 'wrong'

export interface Outcome {
  verdict: Verdict
  /** How many orders end like this. */
  count: number
  state: Record<string, Row[]>
  statuses: Status[]
  /** The order with the fewest switches between transactions: which transaction moves at each step. */
  picks: number[]
  pattern: Pattern | null
}

export interface Exploration {
  level: Level
  total: number
  /** True when the limit on situations was reached, so some orders are missing from the counts. */
  capped: boolean
  outcomes: Outcome[]
  counts: Record<Verdict, number>
}

export type Pattern = 'lost-update' | 'write-skew' | 'phantom' | 'read-skew'

/** Distinct situations worked out per level. Past this the counts are lower bounds. */
export const SITUATION_LIMIT = 20_000

const rowKey = (r: Row) => JSON.stringify(Object.entries(r))
export const stateKey = (state: Record<string, Row[]>) => JSON.stringify(Object.entries(state).map(([t, rows]) => [t, rows.map(rowKey).sort()]))

interface Serial {
  state: string
  /** Per transaction: committed, declined or failed; null when it did not run. */
  statuses: (Status | null)[]
  seen: (Value[][] | null)[]
}

function* permutations(list: number[]): Generator<number[]> {
  if (!list.length) yield []
  for (const x of list) for (const rest of permutations(list.filter((y) => y !== x))) yield [x, ...rest]
}

/** Every result of running some of the transactions one at a time, for each subset. */
export function serialResults(s: Scenario): (subset: number[]) => Serial[] {
  const cache = new Map<string, Serial[]>()
  return (subset) => {
    const key = subset.join()
    let out = cache.get(key)
    if (!out) {
      out = [...permutations(subset)].map((order) => {
        const w = start(s)
        for (const i of order) while (w.txs[i]!.status === 'running') advance(w, s, 'rc', i)
        return { state: stateKey(finalState(w, s)), statuses: w.txs.map((t, i) => (subset.includes(i) ? t.status : null)), seen: w.txs.map((t, i) => (subset.includes(i) ? t.seen : null)) }
      })
      cache.set(key, out)
    }
    return out
  }
}

export interface Result {
  state: Record<string, Row[]>
  statuses: Status[]
  seen: Value[][][]
}

const resultOf = (w: World, s: Scenario): Result => ({ state: finalState(w, s), statuses: w.txs.map((t) => t.status), seen: w.txs.map((t) => t.seen) })

/** Judges a result wherever it came from: the model, or a real database in the tests. */
export function judge(result: Result, serial: (subset: number[]) => Serial[]): Verdict {
  const state = stateKey(result.state)
  const { statuses } = result
  const all = statuses.map((_, i) => i)
  const compare = (ran: number[]): 'same' | 'stale' | null => {
    const fits = serial(ran).filter((x) => x.state === state && ran.every((i) => x.statuses[i] === statuses[i]))
    if (!fits.length) return null
    // What a stopped transaction saw does not matter: the application threw it away.
    return fits.some((x) => ran.every((i) => statuses[i] !== 'committed' || JSON.stringify(x.seen[i]) === JSON.stringify(result.seen[i]))) ? 'same' : 'stale'
  }
  const ran = all.filter((i) => statuses[i] !== 'refused')
  const full = compare(ran)
  if (full === 'stale') return 'stale'
  if (full === 'same') return ran.length === all.length ? 'same' : 'refused'
  // An error such as a duplicate key can come from the overlap; it is safe when the rest is right without that transaction.
  const kept = ran.filter((i) => statuses[i] !== 'failed')
  const rest = kept.length < ran.length ? compare(kept) : null
  return rest === 'same' ? 'refused' : (rest ?? 'wrong')
}

/** Everything that decides what can still happen, with counters reduced to their order so equal situations compare equal. */
function worldKey(w: World): string {
  const ranks = (values: number[]) => {
    const sorted = [...new Set(values)].sort((x, y) => x - y)
    return (v: number) => sorted.indexOf(v)
  }
  const pos = ranks(w.tuples.flatMap((t) => [...t.versions.map((v) => v.pos), ...(t.pending ? [t.pending.pos] : [])]))
  const since = ranks(w.txs.filter((t) => t.waitsFor.length).map((t) => t.waitingSince))
  return JSON.stringify([
    w.tuples.map((t) => [t.table, t.versions.map((v) => [v.seq, pos(v.pos), v.row]), t.pending && [t.pending.tx, pos(t.pending.pos), t.pending.row], t.exclusive, t.share.slice().sort()]),
    w.txs.map((t) => [t.status, t.pc, t.vars, t.snapshot, t.began, t.scan, t.waitsFor, t.waitsFor.length ? since(t.waitingSince) : 0, t.reads.map((r) => [r.table, r.where && print(r.where), r.vars]), t.doomed, t.commitSeq, t.seen]),
    w.conflicts.map((c) => c.join()).sort(),
  ])
}

interface Ending {
  verdict: Verdict
  state: Record<string, Row[]>
  statuses: Status[]
  count: number
  /** By the transaction that moves first: the rest of the order with the fewest switches. */
  best: Map<number, { picks: number[]; switches: number }>
}

/**
 * Many orders pass through the same situation, so each situation is worked out once and its endings are reused.
 * The counts are still counts of orders.
 */
export function explore(s: Scenario, level: Level, limit = SITUATION_LIMIT): Exploration {
  const serial = serialResults(s)
  const known = new Map<string, Map<string, Ending>>()
  let capped = false

  const visit = (w: World): Map<string, Ending> => {
    const next = ready(w)
    if (!next.length) {
      const result = resultOf(w, s)
      const verdict = judge(result, serial)
      const { state, statuses } = result
      return new Map([[`${verdict} ${statuses} ${stateKey(state)}`, { verdict, state, statuses, count: 1, best: new Map([[-1, { picks: [], switches: 0 }]]) }]])
    }
    const key = worldKey(w)
    const seen = known.get(key)
    if (seen) return seen
    const out = new Map<string, Ending>()
    if (known.size >= limit) {
      capped = true
      return out
    }
    for (const i of next) {
      const copy = next.length > 1 ? fork(w) : w
      advance(copy, s, level, i)
      for (const [k, e] of visit(copy)) {
        const rest = [...e.best].map(([first, b]) => ({ picks: b.picks, switches: b.switches + (first === -1 || first === i ? 0 : 1) })).sort((a, b) => a.switches - b.switches)[0]!
        const mine = { picks: [i, ...rest.picks], switches: rest.switches }
        const o = out.get(k)
        if (o) {
          o.count += e.count
          o.best.set(i, mine)
        } else out.set(k, { ...e, best: new Map([[i, mine]]) })
      }
    }
    known.set(key, out)
    return out
  }

  const counts: Record<Verdict, number> = { same: 0, refused: 0, stale: 0, wrong: 0 }
  const order: Verdict[] = ['wrong', 'stale', 'refused', 'same']
  const outcomes = [...visit(start(s)).values()]
    .map(({ best, ...o }): Outcome => {
      counts[o.verdict] += o.count
      const { picks } = [...best.values()].sort((a, b) => a.switches - b.switches)[0]!
      return { ...o, picks, pattern: o.verdict === 'wrong' || o.verdict === 'stale' ? pattern(replay(s, level, picks).world) : null }
    })
    .sort((a, b) => order.indexOf(a.verdict) - order.indexOf(b.verdict) || b.count - a.count)
  return { level, total: order.reduce((n, v) => n + counts[v], 0), capped, outcomes, counts }
}

/** One order again, with every step written down. */
export function replay(s: Scenario, level: Level, picks: number[]): { world: World; events: Event[] } {
  const w = start(s, true)
  for (const i of picks) advance(w, s, level, i)
  return { world: w, events: w.events }
}

/** Name what went wrong from who read what before whose write. */
function pattern(w: World): Pattern {
  const reads = w.events.filter((e) => e.kind === 'read')
  const writes = w.events.filter((e) => e.kind === 'write')
  const committed = (i: number) => w.txs[i]!.status === 'committed'
  for (const r of reads)
    for (const { tuple, seq } of r.touched) {
      if (seq < 0 || !committed(r.tx)) continue
      const mine = writes.some((e) => e.tx === r.tx && w.events.indexOf(e) > w.events.indexOf(r) && e.touched.some((t) => t.tuple === tuple))
      const others = w.tuples[tuple]!.versions.some((v) => v.seq > seq && v.seq < w.txs[r.tx]!.commitSeq!)
      if (mine && others) return 'lost-update'
    }
  const both = w.conflicts.some(([a, b]) => committed(a) && committed(b) && w.conflicts.some(([c, d]) => c === b && d === a))
  if (!both) return 'read-skew'
  return writes.some((e) => e.note === 'inserted') ? 'phantom' : 'write-skew'
}

/** Every order as a list of picks, for checking the model against a real database. */
export function* orders(s: Scenario, level: Level): Generator<{ picks: number[]; result: Result }> {
  function* visit(w: World, picks: number[]): Generator<{ picks: number[]; result: Result }> {
    const next = ready(w)
    if (!next.length) yield { picks, result: resultOf(w, s) }
    for (const i of next) {
      const copy = fork(w)
      advance(copy, s, level, i)
      yield* visit(copy, [...picks, i])
    }
  }
  yield* visit(start(s), [])
}

/** A read and a write that overlapped: the read does not include what the write did. Both are event numbers. */
export interface Missed {
  read: number
  write: number
}

/** For each read of a committed transaction, the committed writes by others that it did not see. */
export function missed(s: Scenario, level: Level, world: World): Missed[] {
  const { events } = world
  const commitAt = world.txs.map((_, i) => events.findIndex((e) => e.tx === i && e.kind === 'commit'))
  const out: Missed[] = []
  events.forEach((r, at) => {
    const step = s.txs[r.tx]!.steps[r.step]
    if (r.kind !== 'read' || commitAt[r.tx]! < 0 || step?.k !== 'sql' || step.sql.k !== 'select') return
    const { table, where } = step.sql
    const snapshot = level === 'rc' ? at : events.findIndex((e) => e.tx === r.tx)
    events.forEach((w, n) => {
      const by = s.txs[w.tx]!.steps[w.step]
      if (w.kind !== 'write' || w.tx === r.tx || commitAt[w.tx]! < snapshot || by?.k !== 'sql' || by.sql.table !== table) return
      // The writer has to have started before the reader finished, or they ran one after the other.
      if (events.findIndex((e) => e.tx === w.tx) > commitAt[r.tx]!) return
      const same = w.touched.some((t) => r.touched.some((x) => x.tuple === t.tuple))
      const fits = w.rows.some((row) => where === null || evaluate(where, row, world.txs[r.tx]!.vars) === true)
      if (same || fits) out.push({ read: at, write: n })
    })
  })
  return out
}

/** What a transaction read, as plain values, without the engine's own markers. */
export interface SerialEnd {
  /** Every sequence that ends this way, with the same reads. */
  orders: number[][]
  state: Record<string, Row[]>
  statuses: Status[]
  reads: Value[][][]
}

const readsOf = (w: World): Value[][][] => w.txs.map((t) => t.seen.filter((x) => !(x.length === 2 && x[0] === 'end')))

/** Every distinct way it can end when the transactions run one at a time. */
export function oneAtATime(s: Scenario): SerialEnd[] {
  const out = new Map<string, SerialEnd>()
  for (const order of permutations(s.txs.map((_, i) => i))) {
    const w = start(s)
    for (const i of order) while (w.txs[i]!.status === 'running') advance(w, s, 'rc', i)
    const { state, statuses } = resultOf(w, s)
    const reads = readsOf(w)
    const key = `${statuses} ${stateKey(state)} ${JSON.stringify(reads)}`
    const known = out.get(key)
    if (known) known.orders.push(order)
    else out.set(key, { orders: [order], state, statuses, reads })
  }
  return [...out.values()]
}

/** The reads of one order. */
export const readsIn = (s: Scenario, level: Level, picks: number[]): Value[][][] => readsOf(replay(s, level, picks).world)
