// A model of how Postgres runs concurrent transactions: row versions, snapshots, row locks and, at
// Serializable, read/write conflict tracking. One call to advance() runs one statement of one transaction.

import { SqlError, evaluate, truth, type Expr, type Row, type Value, type Vars } from './expr.ts'
import { checkRow, findTable, insertRows, sameKey, type Scenario, type Statement, type Table } from './scenario.ts'

export type Level = 'rc' | 'rr' | 'ser'
export const LEVELS: Level[] = ['rc', 'rr', 'ser']
export const LEVEL_NAME: Record<Level, string> = { rc: 'Read Committed', rr: 'Repeatable Read', ser: 'Serializable' }

/** declined: the application's own check stopped it. failed: an error such as a unique key. refused: Postgres asks for a retry. */
export type Status = 'running' | 'committed' | 'declined' | 'failed' | 'refused'

interface Version {
  /** Commit order; 0 is the setup. */
  seq: number
  /** Order of writing, which is the order a table scan finds it in. */
  pos: number
  row: Row | null
}

interface Tuple {
  table: string
  versions: Version[]
  /** A version written by a transaction that has not finished. */
  pending: { tx: number; pos: number; row: Row | null } | null
  exclusive: number | null
  share: number[]
}

/** What a transaction has looked at: every row the condition matches, now or later. */
interface ReadMark {
  table: string
  where: Expr | null
  vars: Vars
}

interface Scan {
  targets: number[]
  at: number
  rows: Row[]
  touched: Event['touched']
}

export interface TxState {
  status: Status
  pc: number
  vars: Vars
  snapshot: number | null
  /** The last commit before its first statement, to tell which transactions overlap. */
  began: number | null
  /** The statement in progress, kept while it waits for a lock. */
  scan: Scan | null
  waitsFor: number[]
  waitingSince: number
  reads: ReadMark[]
  doomed: boolean
  commitSeq: number | null
  /** Results the application saw, in order. */
  seen: Value[][]
  wrote: boolean
}

export interface World {
  tuples: Tuple[]
  txs: TxState[]
  seq: number
  pos: number
  clock: number
  /** reader to writer: the reader saw the state before the write. */
  conflicts: [number, number][]
  events: Event[]
  /** Off while counting every order; on when one order is replayed to show it. */
  trace: boolean
}

export type EventKind = 'read' | 'write' | 'wait' | 'commit' | 'declined' | 'failed' | 'refused'

export interface Event {
  tx: number
  /** Index of the step in the transaction; steps.length is the commit. */
  step: number
  kind: EventKind
  /** Rows read or written. */
  rows: Row[]
  note: string
  /** Continued after waiting for a lock. */
  resumed: boolean
  waitsFor: number[]
  /** For each tuple touched: which commit's version was used. */
  touched: { tuple: number; seq: number }[]
  /** The tables after this event, as a new reader would see them. */
  committed: Record<string, Row[]>
}

class Refusal extends Error {}

export function start(s: Scenario, trace = false): World {
  const w: World = { tuples: [], txs: [], seq: 0, pos: 0, clock: 0, conflicts: [], events: [], trace }
  for (const t of s.tables) for (const row of s.rows[t.name]!) w.tuples.push({ table: t.name, versions: [{ seq: 0, pos: w.pos++, row }], pending: null, exclusive: null, share: [] })
  w.txs = s.txs.map(() => ({ status: 'running', pc: 0, vars: {}, snapshot: null, began: null, scan: null, waitsFor: [], waitingSince: 0, reads: [], doomed: false, commitSeq: null, seen: [], wrote: false }))
  return w
}

/** A copy that shares nothing mutable with the original. Rows are never changed in place, so they are shared. */
export function fork(w: World): World {
  return {
    ...w,
    tuples: w.tuples.map((t) => ({ ...t, versions: t.versions.slice(), share: t.share.slice() })),
    txs: w.txs.map((t) => ({ ...t, vars: { ...t.vars }, scan: t.scan && { ...t.scan, rows: t.scan.rows.slice(), touched: t.scan.touched.slice() }, waitsFor: t.waitsFor.slice(), reads: t.reads.slice(), seen: t.seen.slice() })),
    conflicts: w.conflicts.slice(),
    events: w.events.slice(),
  }
}

export const ready = (w: World): number[] => w.txs.flatMap((t, i) => (t.status === 'running' && !t.waitsFor.length ? [i] : []))

export function finalState(w: World, s: Scenario): Record<string, Row[]> {
  return Object.fromEntries(s.tables.map((t) => [t.name, w.tuples.filter((x) => x.table === t.name).map((x) => x.versions.at(-1)?.row ?? null).filter((r) => r !== null)]))
}

/** Run the next step of a transaction, and then whatever its end releases. */
export function advance(w: World, s: Scenario, level: Level, i: number): void {
  w.clock++
  runStep(w, s, level, i)
  settle(w, s, level)
}

/** Wake transactions whose blockers are gone, longest wait first, and break deadlocks. */
function settle(w: World, s: Scenario, level: Level): void {
  for (;;) {
    const waiting = w.txs.map((t, i) => ({ t, i })).filter((x) => x.t.waitsFor.length).sort((a, b) => a.t.waitingSince - b.t.waitingSince)
    const free = waiting.find((x) => x.t.waitsFor.every((b) => w.txs[b]!.status !== 'running'))
    if (free) {
      free.t.waitsFor = []
      runStep(w, s, level, free.i, true)
      continue
    }
    // The longest waiter's deadlock timer fires first, so it finds the cycle and gives up.
    const stuck = waiting.find((x) => inCycle(w, x.i))
    if (!stuck) return
    stuck.t.waitsFor = []
    end(w, s, stuck.i, 'refused', 'deadlock detected')
  }
}

function inCycle(w: World, start: number): boolean {
  const seen = new Set<number>()
  const todo = [...w.txs[start]!.waitsFor]
  while (todo.length) {
    const i = todo.pop()!
    if (i === start) return true
    if (seen.has(i)) continue
    seen.add(i)
    todo.push(...w.txs[i]!.waitsFor)
  }
  return false
}

function runStep(w: World, s: Scenario, level: Level, i: number, resumed = false): void {
  const tx = w.txs[i]!
  const steps = s.txs[i]!.steps
  if (tx.doomed) return end(w, s, i, 'refused', SERIALIZE)
  if (tx.pc >= steps.length) return commit(w, s, level, i)
  const step = steps[tx.pc]!
  try {
    if (step.k === 'sql') {
      if (tx.snapshot === null || (level === 'rc' && !tx.scan)) tx.snapshot = w.seq
      tx.began ??= w.seq
      const done = statement(w, s, level, i, step.sql, resumed)
      if (!done) return
      tx.scan = null
      if (tx.doomed) return end(w, s, i, 'refused', SERIALIZE)
      tx.pc++
    }
    // The application's own checks take no time in the database, so they run with the statement before them.
    for (;;) {
      const next = steps[tx.pc]
      if (next?.k !== 'require') break
      if (truth(evaluate(next.e, null, tx.vars)) !== true) return end(w, s, i, 'declined', 'the check failed, so the application rolled back')
      tx.pc++
    }
  } catch (e) {
    if (e instanceof Refusal) return end(w, s, i, 'refused', e.message)
    if (e instanceof SqlError) return end(w, s, i, 'failed', e.message)
    throw e
  }
}

const SERIALIZE = 'could not serialize access due to read/write dependencies among transactions'
const UPDATED = 'could not serialize access due to concurrent update'

function log(w: World, s: Scenario, i: number, kind: EventKind, more: Partial<Event> = {}): void {
  if (!w.trace) return
  w.events.push({ tx: i, step: w.txs[i]!.pc, kind, rows: [], note: '', resumed: false, waitsFor: [], touched: [], committed: finalState(w, s), ...more })
}

function end(w: World, s: Scenario, i: number, status: 'declined' | 'failed' | 'refused', note: string): void {
  const tx = w.txs[i]!
  tx.status = status
  tx.waitsFor = []
  tx.scan = null
  w.tuples.forEach((t) => release(t, i))
  w.conflicts = w.conflicts.filter(([a, b]) => a !== i && b !== i)
  log(w, s, i, status, { note })
}

function release(t: Tuple, i: number): void {
  if (t.pending?.tx === i) t.pending = null
  if (t.exclusive === i) t.exclusive = null
  t.share = t.share.filter((x) => x !== i)
}

function commit(w: World, s: Scenario, level: Level, i: number): void {
  const tx = w.txs[i]!
  if (level === 'ser') {
    // Committing first at the end of a chain of two conflicts makes the middle transaction unsafe.
    for (const [pivot, out] of w.conflicts)
      if (out === i && w.txs[pivot]!.status === 'running' && w.conflicts.some(([a, b]) => b === pivot && (a === i || w.txs[a]!.status === 'running'))) w.txs[pivot]!.doomed = true
  }
  tx.commitSeq = ++w.seq
  for (const t of w.tuples) {
    if (t.pending?.tx === i) t.versions.push({ seq: w.seq, pos: t.pending.pos, row: t.pending.row })
    release(t, i)
  }
  tx.status = 'committed'
  log(w, s, i, 'commit')
}

// Reading

function visible(t: Tuple, snapshot: number, i: number): { row: Row | null; pos: number; seq: number } {
  if (t.pending?.tx === i) return { row: t.pending.row, pos: t.pending.pos, seq: -1 }
  const v = t.versions.findLast((x) => x.seq <= snapshot)
  return v ?? { row: null, pos: 0, seq: 0 }
}

const matches = (where: Expr | null, row: Row | null, vars: Vars): row is Row => row !== null && (where === null || truth(evaluate(where, row, vars)) === true)

/** Rows the snapshot shows that match, in the order a table scan would find them. */
function scan(w: World, table: string, where: Expr | null, i: number): number[] {
  const tx = w.txs[i]!
  return w.tuples
    .map((t, k) => ({ t, k, v: t.table === table ? visible(t, tx.snapshot!, i) : null }))
    .filter((x) => x.v && matches(where, x.v.row, tx.vars))
    .sort((a, b) => a.v!.pos - b.v!.pos)
    .map((x) => x.k)
}

/** Returns false when the statement has to wait for a lock. */
function statement(w: World, s: Scenario, level: Level, i: number, q: Statement, resumed: boolean): boolean {
  const tx = w.txs[i]!
  const table = findTable(s, q.table)
  if (q.k === 'insert') return insert(w, s, level, i, q, table, resumed)

  if (!tx.scan) {
    tx.scan = { targets: scan(w, q.table, q.where, i), at: 0, rows: [], touched: [] }
    noteRead(w, level, i, { table: q.table, where: q.where, vars: { ...tx.vars } })
  }
  const work = tx.scan
  const { touched } = work

  if (q.k === 'select' && !q.lock) {
    for (const k of work.targets) {
      const v = visible(w.tuples[k]!, tx.snapshot!, i)
      work.rows.push(v.row!)
      touched.push({ tuple: k, seq: v.seq })
    }
  } else {
    const mode = q.k === 'select' && q.lock === 'share' ? 'share' : 'exclusive'
    for (; work.at < work.targets.length; work.at++) {
      const k = work.targets[work.at]!
      const t = w.tuples[k]!
      const blockers = lockers(t, i, mode)
      if (blockers.length) return wait(w, s, i, blockers, resumed)
      const row = latestFor(t, tx, level, i, q.where)
      // A row that stopped matching while this statement waited is skipped, but Postgres has already locked it.
      if (row || t.versions.at(-1)?.row) {
        if (mode === 'exclusive') t.exclusive = i
        else if (!t.share.includes(i)) t.share.push(i)
      }
      if (!row) continue
      touched.push({ tuple: k, seq: t.pending?.tx === i ? -1 : t.versions.at(-1)!.seq })
      if (q.k === 'select') {
        work.rows.push(row)
        continue
      }
      let next: Row | null = null
      if (q.k === 'update') {
        next = { ...row }
        for (const x of q.set) next[x.col] = evaluate(x.e, row, tx.vars)
        checkRow(next, table)
        const keyed = table.unique.filter((u) => u.some((c) => next![c] !== row[c]))
        const holders = uniqueHolders(w, table, keyed, next, i, k)
        if (holders.length) {
          // The row stays locked while it waits for the other key to settle.
          return wait(w, s, i, holders, resumed)
        }
      }
      write(w, level, i, k, next)
      work.rows.push(next ?? row)
    }
  }

  if (q.k === 'select') {
    const result = project(q, work.rows, tx.vars)
    tx.vars.rows = result.length
    tx.seen.push(...result.map((r) => Object.values(r)), ['end', result.length])
    if (q.into) tx.vars[q.into] = result[0] ? Object.values(result[0])[0]! : null
    log(w, s, i, 'read', { rows: result, resumed, touched })
  } else {
    tx.vars.rows = work.rows.length
    log(w, s, i, 'write', { rows: work.rows, resumed, touched, note: q.k === 'delete' ? 'deleted' : '' })
  }
  return true
}

function wait(w: World, s: Scenario, i: number, blockers: number[], resumed: boolean): false {
  const tx = w.txs[i]!
  tx.waitsFor = blockers
  tx.waitingSince = w.clock
  log(w, s, i, 'wait', { waitsFor: blockers, resumed })
  return false
}

function lockers(t: Tuple, i: number, mode: 'share' | 'exclusive'): number[] {
  const out = new Set<number>()
  if (t.pending && t.pending.tx !== i) out.add(t.pending.tx)
  if (t.exclusive !== null && t.exclusive !== i) out.add(t.exclusive)
  if (mode === 'exclusive') t.share.forEach((x) => x !== i && out.add(x))
  return [...out]
}

/**
 * The version a write or lock works on. Read Committed moves on to the newest committed version and checks the
 * condition again, on that row only. The higher levels refuse instead.
 */
function latestFor(t: Tuple, tx: TxState, level: Level, i: number, where: Expr | null): Row | null {
  if (t.pending?.tx === i) return t.pending.row
  const last = t.versions.at(-1)!
  if (last.seq <= tx.snapshot!) return last.row
  if (level !== 'rc') throw new Refusal(UPDATED)
  return matches(where, last.row, tx.vars) ? last.row : null
}

// Writing

function write(w: World, level: Level, i: number, k: number, row: Row | null): void {
  const t = w.tuples[k]!
  const before = t.pending?.row ?? t.versions.at(-1)?.row ?? null
  t.pending = { tx: i, pos: w.pos++, row }
  t.exclusive = i
  w.txs[i]!.wrote = true
  w.txs.forEach((other, j) => {
    if (j !== i && overlaps(w, i, j) && other.reads.some((r) => r.table === t.table && (matches(r.where, before, r.vars) || matches(r.where, row, r.vars)))) conflict(w, level, j, i)
  })
}

function insert(w: World, s: Scenario, level: Level, i: number, q: Extract<Statement, { k: 'insert' }>, table: Table, resumed: boolean): boolean {
  const tx = w.txs[i]!
  tx.scan ??= { targets: [], at: 0, rows: [], touched: [] }
  const rows = insertRows(q, table, tx.vars)
  for (; tx.scan.at < rows.length; tx.scan.at++) {
    const row = rows[tx.scan.at]!
    const holders = uniqueHolders(w, table, table.unique, row, i, null)
    if (holders.length) return wait(w, s, i, holders, resumed)
    w.tuples.push({ table: table.name, versions: [], pending: null, exclusive: null, share: [] })
    write(w, level, i, w.tuples.length - 1, row)
    tx.scan.rows.push(row)
  }
  tx.vars.rows = rows.length
  log(w, s, i, 'write', { rows, resumed, note: 'inserted' })
  return true
}

/** Unfinished transactions that may or may not leave this key behind. Throws when a committed row already has it. */
function uniqueHolders(w: World, table: Table, keys: string[][], row: Row, i: number, self: number | null): number[] {
  const wait = new Set<number>()
  for (const key of keys)
    w.tuples.forEach((t, k) => {
      if (k === self || t.table !== table.name) return
      const last = t.versions.at(-1)?.row ?? null
      const mine = t.pending?.tx === i
      if (t.pending && !mine && [t.pending.row, last].some((r) => r && sameKey(key, r, row))) wait.add(t.pending.tx)
      else if (sameKey(key, (mine ? t.pending!.row : last) ?? NO_ROW(key), row)) throw new SqlError(`duplicate key value violates unique constraint on ${table.name} (${key.join(', ')})`)
    })
  return [...wait]
}

const NO_ROW = (key: string[]): Row => Object.fromEntries(key.map((c) => [c, null]))

// Conflicts between overlapping transactions: tracked at every level to name what went wrong, acted on only at Serializable

const overlaps = (w: World, i: number, j: number): boolean => {
  const [a, b] = [w.txs[i]!, w.txs[j]!]
  const alive = (t: TxState) => t.status === 'running' || t.status === 'committed'
  if (!alive(b) || b.began === null) return false
  return (a.commitSeq === null || a.commitSeq > b.began) && (b.commitSeq === null || b.commitSeq > a.began!)
}

function noteRead(w: World, level: Level, i: number, mark: ReadMark): void {
  const tx = w.txs[i]!
  tx.reads.push(mark)
  for (const t of w.tuples) {
    if (t.table !== mark.table) continue
    const seen = visible(t, tx.snapshot!, i).row
    const affected = (row: Row | null) => matches(mark.where, seen, mark.vars) || matches(mark.where, row, mark.vars)
    if (t.pending && t.pending.tx !== i && affected(t.pending.row)) conflict(w, level, i, t.pending.tx)
    for (const v of t.versions) {
      if (v.seq <= tx.snapshot!) continue
      const writer = w.txs.findIndex((x) => x.commitSeq === v.seq)
      if (writer !== i && affected(v.row)) conflict(w, level, i, writer)
    }
  }
}

/** Two conflicts in a row, with the last transaction committed first, can make a result no serial order gives. */
function conflict(w: World, level: Level, reader: number, writer: number): void {
  if (w.conflicts.some(([a, b]) => a === reader && b === writer)) return
  w.conflicts.push([reader, writer])
  if (level !== 'ser') return
  for (const [a, pivot] of w.conflicts)
    for (const [p, c] of w.conflicts) {
      if (p !== pivot || w.txs[c]!.commitSeq === null) continue
      const first = w.txs[c]!.commitSeq!
      if ([a, pivot].some((x) => x !== c && w.txs[x]!.commitSeq !== null && w.txs[x]!.commitSeq! < first)) continue
      const victim = w.txs[pivot]!.status === 'running' ? pivot : w.txs[a]!.status === 'running' ? a : null
      if (victim !== null) w.txs[victim]!.doomed = true
    }
}

// Results

export function project(q: Extract<Statement, { k: 'select' }>, rows: Row[], vars: Vars): Row[] {
  if (q.items === '*') return rows
  const items = q.items
  const bases = items.map((it) => it.fn ?? (it.e?.k === 'col' ? it.e.name : 'value'))
  const label = (n: number) => (bases.filter((b) => b === bases[n]).length > 1 ? `${bases[n]}_${n + 1}` : bases[n]!)
  if (!items[0]!.fn) return rows.map((r) => Object.fromEntries(items.map((it, n) => [label(n), evaluate(it.e!, r, vars)])))
  return [
    Object.fromEntries(
      items.map((it, n) => {
        const values = it.e ? rows.map((r) => evaluate(it.e!, r, vars)).filter((v) => v !== null) : rows.map(() => 1)
        return [label(n), aggregate(it.fn!, values)]
      }),
    ),
  ]
}

function aggregate(fn: 'count' | 'sum' | 'min' | 'max', values: (number | string | boolean)[]): Value {
  if (fn === 'count') return values.length
  if (!values.length) return null
  if (fn === 'sum')
    return values.reduce<number>((n, v) => {
      if (typeof v !== 'number') throw new SqlError('sum needs numbers.')
      return n + v
    }, 0)
  return values.reduce((a, b) => ((fn === 'min' ? b < a : b > a) ? b : a))
}
