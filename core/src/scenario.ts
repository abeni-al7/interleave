// A scenario: tables with their first rows, and two or three transactions with the application's own steps.
//
//   setup:
//     create table accounts (id int primary key, balance int);
//     insert into accounts values (1, 100);
//
//   transaction ada:
//     bal = select balance from accounts where id = 1;
//     require :bal >= 80;
//     update accounts set balance = :bal - 80 where id = 1;
//
// "name = select ..." keeps the first column of the first row. "require" stops with a rollback when the check fails.
// :rows is the number of rows the last statement touched. BEGIN and COMMIT are added.

import { Reader, SqlError, evaluate, expression, print, walk, type Expr, type Row, type Value } from './expr.ts'

export type ColumnType = 'int' | 'text' | 'boolean'

export interface Table {
  name: string
  columns: { name: string; type: ColumnType; notNull: boolean }[]
  /** Sets of columns that must be unique together; the primary key comes first. */
  unique: string[][]
}

export interface Item {
  fn: 'count' | 'sum' | 'min' | 'max' | null
  /** null for count(*). */
  e: Expr | null
}

export type Statement =
  | { k: 'select'; table: string; items: Item[] | '*'; where: Expr | null; lock: 'update' | 'share' | null; into: string | null }
  | { k: 'insert'; table: string; columns: string[]; rows: Expr[][] }
  | { k: 'update'; table: string; set: { col: string; e: Expr }[]; where: Expr | null }
  | { k: 'delete'; table: string; where: Expr | null }

export type Step = { line: number; text: string } & ({ k: 'sql'; sql: Statement } | { k: 'require'; e: Expr })

export interface Tx {
  name: string
  line: number
  steps: Step[]
}

export interface Scenario {
  tables: Table[]
  rows: Record<string, Row[]>
  txs: Tx[]
}

export interface Problem {
  line: number
  message: string
}

export const INPUT_LIMIT = 20_000
export const MAX_TXS = 3
export const MAX_STATEMENTS = 6
const MAX_ROWS = 50

const TYPES: Record<string, ColumnType> = { int: 'int', integer: 'int', bigint: 'int', text: 'text', varchar: 'text', boolean: 'boolean', bool: 'boolean' }

interface Piece {
  line: number
  text: string
}

/** Statements end at a semicolon outside quotes and comments. */
function pieces(lines: Piece[]): { done: Piece[]; open: Piece | null } {
  const done: Piece[] = []
  let cur: Piece | null = null
  let quoted = false
  for (const { line, text } of lines) {
    for (let i = 0; i < text.length; i++) {
      const c = text[i]!
      if (!quoted && c === '-' && text[i + 1] === '-') break
      if (c === "'") quoted = !quoted
      if (!quoted && c === ';') {
        if (cur) done.push({ line: cur.line, text: cur.text.trim() })
        cur = null
      } else if (cur) cur.text += c
      else if (/\S/.test(c)) cur = { line, text: c }
    }
    if (cur) cur.text += ' '
  }
  return { done, open: cur }
}

export function readScenario(text: string): { scenario: Scenario | null; problems: Problem[] } {
  const problems: Problem[] = []
  if (text.length > INPUT_LIMIT) return { scenario: null, problems: [{ line: 1, message: `The scenario is over ${INPUT_LIMIT / 1000} KB.` }] }
  const s: Scenario = { tables: [], rows: {}, txs: [] }
  let section: { tx: Tx | null; lines: Piece[] } | null = null

  const close = () => {
    if (!section) return
    const { tx, lines } = section
    const { done, open } = pieces(lines)
    if (open) problems.push({ line: open.line, message: 'This statement has no semicolon at the end.' })
    for (const p of done)
      try {
        if (tx) tx.steps.push(step(p))
        else setup(p.text, s)
      } catch (e) {
        if (!(e instanceof SqlError)) throw e
        problems.push({ line: p.line, message: e.message })
      }
  }

  text.replace(/\r/g, '').split('\n').forEach((raw, i) => {
    const line = i + 1
    const head = /^\s*(setup|transaction\s+([A-Za-z][\w-]*))\s*:\s*(--.*)?$/i.exec(raw)
    if (head) {
      close()
      const tx = head[2] ? { name: head[2], line, steps: [] } : null
      if (tx) s.txs.push(tx)
      section = { tx, lines: [] }
    } else if (section) section.lines.push({ line, text: raw })
    else if (raw.trim() && !raw.trim().startsWith('--')) {
      problems.push({ line, message: 'Start with "setup:" or "transaction name:" on its own line.' })
      section = { tx: null, lines: [] }
    }
  })
  close()
  if (!text.trim()) return { scenario: null, problems: [] }
  if (!problems.length) problems.push(...check(s))
  return { scenario: problems.length ? null : s, problems: problems.sort((a, b) => a.line - b.line) }
}

function check(s: Scenario): Problem[] {
  const out: Problem[] = []
  if (!s.tables.length) out.push({ line: 1, message: 'The setup needs a CREATE TABLE.' })
  if (s.txs.length < 2 || s.txs.length > MAX_TXS) out.push({ line: s.txs[MAX_TXS]?.line ?? 1, message: `Give two or three transactions; this has ${s.txs.length}.` })
  const names = new Set<string>()
  for (const tx of s.txs) {
    if (names.has(tx.name)) out.push({ line: tx.line, message: `There are two transactions called ${tx.name}.` })
    names.add(tx.name)
    const sql = tx.steps.filter((x) => x.k === 'sql')
    if (!sql.length) out.push({ line: tx.line, message: `${tx.name} has no SQL statement.` })
    if (sql.length > MAX_STATEMENTS) out.push({ line: sql[MAX_STATEMENTS]!.line, message: `A transaction can hold ${MAX_STATEMENTS} SQL statements here.` })
    const known = new Set<string>()
    for (const st of tx.steps)
      try {
        checkStep(st, s, known)
      } catch (e) {
        if (!(e instanceof SqlError)) throw e
        out.push({ line: st.line, message: e.message })
      }
  }
  return out
}

function checkStep(st: Step, s: Scenario, known: Set<string>): void {
  const names = (e: Expr | null, t: Table | null) =>
    e &&
    walk(e, (x) => {
      if (x.k === 'var' && !known.has(x.name)) throw new SqlError(`:${x.name} is used before it is set.`)
      if (x.k === 'col' && !t?.columns.some((c) => c.name === x.name)) throw new SqlError(t ? `${t.name} has no column ${x.name}.` : `${x.name} is not known here. For a saved value write :${x.name}.`)
    })
  if (st.k === 'require') return void names(st.e, null)
  const q = st.sql
  const t = findTable(s, q.table)
  if (q.k === 'select') {
    if (q.items !== '*') q.items.forEach((i) => names(i.e, t))
    names(q.where, t)
    if (q.into) known.add(q.into)
  } else if (q.k === 'insert') q.rows.flat().forEach((e) => names(e, null))
  else {
    names(q.where, t)
    if (q.k === 'update')
      for (const x of q.set) {
        names(x.e, t)
        if (!t.columns.some((c) => c.name === x.col)) throw new SqlError(`${t.name} has no column ${x.col}.`)
      }
  }
  known.add('rows')
}

export function findTable(s: Scenario, name: string): Table {
  const t = s.tables.find((x) => x.name === name)
  if (!t) throw new SqlError(`The setup does not create a table called ${name}.`)
  return t
}

function setup(text: string, s: Scenario): void {
  const r = new Reader(text)
  if (r.eat('create')) {
    const t = createTable(r)
    if (s.tables.some((x) => x.name === t.name)) throw new SqlError(`${t.name} is created twice.`)
    s.tables.push(t)
    s.rows[t.name] = []
    return
  }
  if (!r.is('insert')) throw new SqlError('The setup takes CREATE TABLE and INSERT.')
  const q = statement(r)
  if (q.k !== 'insert') return
  const t = findTable(s, q.table)
  for (const row of insertRows(q, t, {})) {
    const rows = s.rows[t.name]!
    if (rows.length >= MAX_ROWS) throw new SqlError(`A table can start with ${MAX_ROWS} rows here.`)
    if (t.unique.some((u) => rows.some((x) => sameKey(u, x, row)))) throw new SqlError('This row repeats a unique key.')
    rows.push(row)
  }
}

export const sameKey = (cols: string[], a: Row, b: Row) => cols.every((c) => a[c] !== null && a[c] === b[c])

/** The rows an INSERT makes, with types checked and missing columns null. */
export function insertRows(q: Extract<Statement, { k: 'insert' }>, t: Table, vars: Record<string, Value>): Row[] {
  const columns = q.columns.length ? q.columns : t.columns.map((c) => c.name)
  for (const c of columns) if (!t.columns.some((x) => x.name === c)) throw new SqlError(`${t.name} has no column ${c}.`)
  return q.rows.map((values) => {
    if (values.length !== columns.length) throw new SqlError(`${columns.length} columns but ${values.length} values.`)
    const row: Row = Object.fromEntries(t.columns.map((c) => [c.name, null]))
    values.forEach((e, i) => (row[columns[i]!] = evaluate(e, null, vars)))
    checkRow(row, t)
    return row
  })
}

export function checkRow(row: Row, t: Table): void {
  for (const c of t.columns) {
    const v = row[c.name]!
    if (v === null && c.notNull) throw new SqlError(`${t.name}.${c.name} cannot be null.`)
    if (v !== null && typeof v !== { int: 'number', text: 'string', boolean: 'boolean' }[c.type]) throw new SqlError(`${t.name}.${c.name} is ${c.type}, and this value is not.`)
  }
}

function createTable(r: Reader): Table {
  r.need('table')
  const t: Table = { name: r.name('a table name'), columns: [], unique: [] }
  const named = () => {
    r.need('(')
    const cols = r.list_(() => r.name('a column'))
    r.need(')')
    return cols
  }
  let primary: string[] | null = null
  r.need('(')
  r.list_(() => {
    if (r.eat('primary')) {
      r.need('key')
      primary = named()
      return
    }
    if (r.eat('unique')) return void t.unique.push(named())
    const name = r.name('a column name')
    const type = TYPES[r.next.v]
    if (!type) throw new SqlError(`"${r.next.v}" is not a supported type. Use int, text or boolean.`)
    r.i++
    if (type === 'text' && r.eat('(')) {
      r.i++
      r.need(')')
    }
    const col = { name, type, notNull: false }
    t.columns.push(col)
    for (;;)
      if (r.eat('primary')) {
        r.need('key')
        primary = [name]
      } else if (r.eat('unique')) t.unique.push([name])
      else if (r.eat('not')) {
        r.need('null')
        col.notNull = true
      } else if (!r.eat('null')) break
  })
  r.need(')')
  r.done()
  if (primary) t.unique.unshift(primary)
  for (const u of t.unique) for (const c of u) if (!t.columns.some((x) => x.name === c)) throw new SqlError(`${t.name} has no column ${c}.`)
  for (const c of t.columns) if ((primary as string[] | null)?.includes(c.name)) c.notNull = true
  return t
}

function step(p: Piece): Step {
  const base = { line: p.line, text: p.text }
  if (/^(begin|commit|start\s+transaction)$/i.test(p.text)) throw new SqlError('BEGIN and COMMIT are added for you; leave them out.')
  const check = /^require\s+(.*)$/is.exec(p.text)
  if (check) {
    const r = new Reader(check[1]!)
    const e = expression(r)
    r.done()
    return { ...base, k: 'require', e }
  }
  const into = /^([A-Za-z_]\w*)\s*=\s*(select\b.*)$/is.exec(p.text)
  const sql = statement(new Reader(into ? into[2]! : p.text))
  if (into && sql.k === 'select') {
    sql.into = into[1]!.toLowerCase()
    if (sql.into === 'rows') throw new SqlError(':rows is set by every statement; pick another name.')
    if (sql.items === '*' || sql.items.length !== 1) throw new SqlError('To keep a result, select exactly one column.')
  }
  return { ...base, k: 'sql', sql }
}

const FUNCTIONS = ['count', 'sum', 'min', 'max'] as const

function statement(r: Reader): Statement {
  const where = () => (r.eat('where') ? expression(r) : null)
  let q: Statement
  if (r.eat('select')) {
    const items: Item[] | '*' = r.eat('*')
      ? '*'
      : r.list_(() => {
          const fn = FUNCTIONS.find((f) => r.is(f) && r.list[r.i + 1]!.v === '(')
          if (!fn) return { fn: null, e: expression(r) }
          r.i += 2
          const e = fn === 'count' && r.eat('*') ? null : expression(r)
          r.need(')')
          return { fn, e }
        })
    r.need('from')
    const table = r.name('a table name')
    const w = where()
    let lock: 'update' | 'share' | null = null
    if (r.eat('for')) {
      lock = r.eat('update') ? 'update' : 'share'
      if (lock === 'share') r.need('share')
    }
    if (items !== '*') {
      const grouped = items.filter((i) => i.fn).length
      if (grouped && grouped < items.length) throw new SqlError('Mixing columns with count, sum, min or max needs GROUP BY, which is not supported.')
      if (grouped && lock) throw new SqlError('Postgres does not allow FOR UPDATE or FOR SHARE with count, sum, min or max.')
    }
    q = { k: 'select', table, items, where: w, lock, into: null }
  } else if (r.eat('insert')) {
    r.need('into')
    const table = r.name('a table name')
    let columns: string[] = []
    if (r.eat('(')) {
      columns = r.list_(() => r.name('a column'))
      r.need(')')
    }
    r.need('values')
    const rows = r.list_(() => {
      r.need('(')
      const row = r.list_(() => expression(r))
      r.need(')')
      return row
    })
    q = { k: 'insert', table, columns, rows }
  } else if (r.eat('update')) {
    const table = r.name('a table name')
    r.need('set')
    const set = r.list_(() => {
      const col = r.name('a column')
      r.need('=')
      return { col, e: expression(r) }
    })
    q = { k: 'update', table, set, where: where() }
  } else if (r.eat('delete')) {
    r.need('from')
    q = { k: 'delete', table: r.name('a table name'), where: where() }
  } else throw new SqlError(`"${r.next.v}" does not start a supported step. Use SELECT, INSERT, UPDATE, DELETE or require.`)
  r.done()
  return q
}

export function printStatement(q: Statement): string {
  const where = 'where' in q && q.where ? ` WHERE ${print(q.where)}` : ''
  switch (q.k) {
    case 'select': {
      const items = q.items === '*' ? '*' : q.items.map((i) => (i.fn ? `${i.fn}(${i.e ? print(i.e) : '*'})` : print(i.e!))).join(', ')
      return `${q.into ? `${q.into} = ` : ''}SELECT ${items} FROM ${q.table}${where}${q.lock ? ` FOR ${q.lock.toUpperCase()}` : ''}`
    }
    case 'insert':
      return `INSERT INTO ${q.table}${q.columns.length ? ` (${q.columns.join(', ')})` : ''} VALUES ${q.rows.map((r) => `(${r.map(print).join(', ')})`).join(', ')}`
    case 'update':
      return `UPDATE ${q.table} SET ${q.set.map((x) => `${x.col} = ${print(x.e)}`).join(', ')}${where}`
    case 'delete':
      return `DELETE FROM ${q.table}${where}`
  }
}

export const printStep = (s: Step): string => (s.k === 'require' ? `require ${print(s.e)}` : printStatement(s.sql))
