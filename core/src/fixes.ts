// Known repairs for a race, rewritten for this scenario and replayed over every order before they are offered.

import { print, replaceVar, walk, type Expr } from './expr.ts'
import type { Level } from './engine.ts'
import { explore, type Exploration } from './explore.ts'
import { printStep, readScenario, type Scenario, type Statement, type Step, type Tx } from './scenario.ts'

export interface Fix {
  id: 'atomic' | 'lock' | 'order' | 'rr' | 'ser'
  title: string
  why: string
  level: Level
  /** The steps of each transaction the fix rewrites. */
  changed: { name: string; steps: string[] }[]
  result: Exploration
  /** No order gives a wrong or impossible result. */
  works: boolean
  /** Some orders are refused, so the application must run the transaction again. */
  retries: boolean
}

const sqlStep = (line: number, sql: Statement): Step => {
  const st: Step = { k: 'sql', sql, line, text: '' }
  return { ...st, text: printStep(st) }
}
const requireStep = (line: number, e: Expr): Step => {
  const st: Step = { k: 'require', e, line, text: '' }
  return { ...st, text: printStep(st) }
}

const uses = (e: Expr | null, name: string): boolean => {
  let found = false
  if (e) walk(e, (x) => (found ||= x.k === 'var' && x.name === name))
  return found
}

const stepUses = (s: Step, name: string): boolean => {
  if (s.k === 'require') return uses(s.e, name)
  const q = s.sql
  if (q.k === 'insert') return q.rows.flat().some((e) => uses(e, name))
  if (q.k === 'update') return uses(q.where, name) || q.set.some((x) => uses(x.e, name))
  if (q.k === 'select') return uses(q.where, name) || (q.items !== '*' && q.items.some((i) => uses(i.e, name)))
  return uses(q.where, name)
}

/** Read a column, check it, write it back: fold all three into the UPDATE. */
function atomic(tx: Tx): Tx | null {
  for (let at = 0; at < tx.steps.length; at++) {
    const read = tx.steps[at]!
    if (read.k !== 'sql' || read.sql.k !== 'select' || !read.sql.into || read.sql.items === '*') continue
    const item = read.sql.items[0]!
    if (item.fn || item.e?.k !== 'col') continue
    const { into, table, where } = read.sql
    const column = item.e
    let next = at + 1
    const checks: Expr[] = []
    for (let s = tx.steps[next]; s?.k === 'require'; s = tx.steps[++next]) checks.push(s.e)
    const write = tx.steps[next]
    if (write?.k !== 'sql' || write.sql.k !== 'update' || write.sql.table !== table || !where || !write.sql.where || print(write.sql.where) !== print(where)) continue
    if (!write.sql.set.some((x) => x.col === column.name && uses(x.e, into))) continue
    if (checks.some((e) => uses(e, 'rows')) || tx.steps.slice(next + 1).some((s) => stepUses(s, into))) continue
    const full = checks.map((e) => replaceVar(e, into, column)).reduce<Expr>((a, b) => ({ k: 'bin', op: 'and', a, b }), where)
    const update = sqlStep(write.line, { ...write.sql, set: write.sql.set.map((x) => ({ ...x, e: replaceVar(x.e, into, column) })), where: full })
    const confirm = checks.length ? [requireStep(write.line, { k: 'bin', op: '>', a: { k: 'var', name: 'rows' }, b: { k: 'lit', v: 0 } })] : []
    return { ...tx, steps: [...tx.steps.slice(0, at), update, ...confirm, ...tx.steps.slice(next + 1)] }
  }
  return null
}

/** Lock what is read. Counts and sums cannot be locked, so their rows are locked first. */
function lock(tx: Tx): Tx | null {
  if (!tx.steps.some((s) => s.k === 'sql' && s.sql.k !== 'select')) return null
  let changed = false
  const steps = tx.steps.flatMap((s): Step[] => {
    if (s.k !== 'sql' || s.sql.k !== 'select' || s.sql.lock) return [s]
    changed = true
    if (s.sql.items === '*' || !s.sql.items[0]!.fn) return [sqlStep(s.line, { ...s.sql, lock: 'update' })]
    return [sqlStep(s.line, { k: 'select', table: s.sql.table, items: '*', where: s.sql.where, lock: 'update', into: null }), s]
  })
  return changed ? { ...tx, steps } : null
}

/** Independent updates in one agreed order, so no two transactions wait for each other. */
function sameOrder(tx: Tx): Tx | null {
  const key = (s: Step) => (s.k === 'sql' && s.sql.k === 'update' ? `${s.sql.table} ${s.sql.where ? print(s.sql.where) : ''}` : null)
  let vars = false
  for (const s of tx.steps) if (s.k !== 'sql' || key(s) === null) return null
    else if (s.sql.k === 'update') for (const e of [s.sql.where, ...s.sql.set.map((x) => x.e)]) if (e) walk(e, (x) => (vars ||= x.k === 'var'))
  const keys = tx.steps.map((s) => key(s)!)
  if (vars || new Set(keys).size < keys.length) return null
  const steps = [...tx.steps].sort((a, b) => (key(a)! < key(b)! ? -1 : 1))
  return steps.some((s, i) => s !== tx.steps[i]) ? { ...tx, steps } : null
}

const rewrite = (s: Scenario, f: (tx: Tx) => Tx | null): { scenario: Scenario; changed: Fix['changed'] } | null => {
  const txs = s.txs.map((tx) => f(tx))
  if (txs.every((x) => x === null)) return null
  return { scenario: { ...s, txs: txs.map((x, i) => x ?? s.txs[i]!) }, changed: txs.flatMap((x) => (x ? [{ name: x.name, steps: x.steps.map(printStep) }] : [])) }
}

export function fixes(s: Scenario, levels: Record<Level, Exploration>): Fix[] {
  const base = levels.rc
  const broken = base.counts.wrong + base.counts.stale > 0
  if (!broken && !base.counts.refused) return []
  const out: Fix[] = []
  const add = (id: Fix['id'], title: string, why: string, level: Level, changed: Fix['changed'], result: Exploration) =>
    out.push({ id, title, why, level, changed, result, works: result.counts.wrong + result.counts.stale === 0, retries: result.counts.refused > 0 })

  if (!broken) {
    const r = rewrite(s, sameOrder)
    if (r) add('order', 'Update rows in the same order everywhere', 'Two transactions deadlock when each holds a row the other needs. If both take the rows in one agreed order, one simply waits.', 'rc', r.changed, explore(r.scenario, 'rc'))
    return out.filter((f) => f.works && !f.retries)
  }

  const one = rewrite(s, atomic)
  if (one) add('atomic', 'Do it in one UPDATE', 'Postgres reads the newest value, checks it and writes it under one row lock, so there is no gap for another transaction to use.', 'rc', one.changed, explore(one.scenario, 'rc'))
  // Locks hold rows that exist. They cannot stop a row that is not there yet, so they are no repair for a phantom.
  if (!base.outcomes.some((o) => o.pattern === 'phantom')) {
    const held = rewrite(s, lock)
    if (held) add('lock', 'Lock the rows when you read them', 'FOR UPDATE makes the second transaction wait at its read, so it sees what the first one left behind.', 'rc', held.changed, explore(held.scenario, 'rc'))
  }
  const rr = levels.rr.counts
  const rrWhy = rr.wrong + rr.stale
    ? 'The transactions write different rows, so Repeatable Read has nothing to refuse.'
    : 'Each transaction sees one fixed moment, and Postgres refuses a write to a row that changed since.'
  add('rr', 'Run at Repeatable Read', rrWhy, 'rr', [], levels.rr)
  add('ser', 'Run at Serializable', 'Postgres watches what each transaction read and refuses one whenever the mix could not have happened one at a time.', 'ser', [], levels.ser)
  return [...out.filter((f) => f.works), ...out.filter((f) => !f.works)]
}

/** The scenario text with a repair written into it; everything else stays as the user wrote it. */
export function applyFix(text: string, fix: Fix): string {
  const { scenario } = readScenario(text)
  if (!scenario) return text
  const lines = text.replace(/\r/g, '').split('\n')
  for (const tx of [...scenario.txs].reverse()) {
    const changed = fix.changed.find((c) => c.name === tx.name)
    if (!changed) continue
    let end = tx.line
    while (end < lines.length && !/^\s*(setup|transaction\s+[A-Za-z][\w-]*)\s*:/i.test(lines[end]!)) end++
    lines.splice(tx.line, end - tx.line, ...changed.steps.map((x) => `  ${x};`), '')
  }
  return lines.join('\n')
}
