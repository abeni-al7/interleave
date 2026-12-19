// Expressions: tokens, a small precedence parser, SQL's three-valued evaluation, and printing back to SQL.

export type Value = number | string | boolean | null
export type Row = Record<string, Value>

export type Expr =
  | { k: 'lit'; v: Value }
  | { k: 'col'; name: string }
  | { k: 'var'; name: string }
  | { k: 'not' | 'neg'; a: Expr }
  | { k: 'isnull'; a: Expr; negated: boolean }
  | { k: 'in'; a: Expr; list: Expr[]; negated: boolean }
  | { k: 'bin'; op: string; a: Expr; b: Expr }

export class SqlError extends Error {}

export interface Token {
  t: 'word' | 'num' | 'str' | 'var' | 'op' | 'end'
  v: string
}

const TOKEN = /\s+|--[^\n]*|([A-Za-z_][A-Za-z0-9_]*)|(\d+)(?![\d.A-Za-z_])|'((?:[^']|'')*)'|:([A-Za-z_][A-Za-z0-9_]*)|(<=|>=|<>|!=|\|\||[-+*/%(),=<>])/y

export function tokens(text: string): Token[] {
  const out: Token[] = []
  TOKEN.lastIndex = 0
  while (TOKEN.lastIndex < text.length) {
    const at = TOKEN.lastIndex
    const m = TOKEN.exec(text)
    if (!m) {
      if (/^\d+\./.test(text.slice(at))) throw new SqlError('Only whole numbers are supported; keep money in cents.')
      throw new SqlError(`Cannot read "${text.slice(at, at + 12).split('\n')[0]}".`)
    }
    if (m[1] !== undefined) out.push({ t: 'word', v: m[1].toLowerCase() })
    else if (m[2] !== undefined) out.push({ t: 'num', v: m[2] })
    else if (m[3] !== undefined) out.push({ t: 'str', v: m[3].replace(/''/g, "'") })
    else if (m[4] !== undefined) out.push({ t: 'var', v: m[4].toLowerCase() })
    else if (m[5] !== undefined) out.push({ t: 'op', v: m[5] === '!=' ? '<>' : m[5] })
  }
  out.push({ t: 'end', v: 'the end' })
  return out
}

export const KEYWORDS = new Set(['select', 'from', 'where', 'and', 'or', 'not', 'in', 'is', 'null', 'true', 'false', 'for', 'update', 'share', 'set', 'insert', 'into', 'values', 'delete', 'create', 'table', 'primary', 'key', 'unique', 'join', 'order', 'group', 'limit', 'on', 'returning', 'having', 'union', 'default', 'references', 'check'])

export class Reader {
  list: Token[]
  i = 0
  constructor(text: string) {
    this.list = tokens(text)
  }
  get next(): Token {
    return this.list[this.i]!
  }
  is(v: string): boolean {
    return (this.next.t === 'word' || this.next.t === 'op') && this.next.v === v
  }
  eat(v: string): boolean {
    if (!this.is(v)) return false
    this.i++
    return true
  }
  need(v: string): void {
    if (!this.eat(v)) throw new SqlError(`Expected ${v.toUpperCase()} before "${this.next.v}".`)
  }
  name(what: string): string {
    const t = this.next
    if (t.t !== 'word' || KEYWORDS.has(t.v)) throw new SqlError(`Expected ${what} before "${t.v}".`)
    this.i++
    return t.v
  }
  done(): void {
    if (this.next.t !== 'end') throw new SqlError(`Did not expect "${this.next.v}" here. Joins, subqueries, ORDER BY and RETURNING are not supported.`)
  }
  list_<T>(item: () => T): T[] {
    const out = [item()]
    while (this.eat(',')) out.push(item())
    return out
  }
}

const LEVELS: string[][] = [['or'], ['and'], ['=', '<>', '<', '<=', '>', '>='], ['+', '-', '||'], ['*', '/', '%']]
const MAX_DEPTH = 60

export function expression(r: Reader, level = 0, depth = 0): Expr {
  if (depth > MAX_DEPTH) throw new SqlError('This expression is nested too deeply.')
  if (level === 2 && r.eat('not')) return { k: 'not', a: expression(r, 2, depth + 1) }
  if (level === LEVELS.length) return unary(r, depth)
  let a = expression(r, level + 1, depth + (level === 0 ? 1 : 0))
  for (;;) {
    const op = LEVELS[level]!.find((o) => r.is(o))
    if (op) {
      r.i++
      a = { k: 'bin', op, a, b: expression(r, level + 1, depth) }
    } else if (level === 2 && r.is('is')) {
      r.i++
      const negated = r.eat('not')
      r.need('null')
      a = { k: 'isnull', a, negated }
    } else if (level === 2 && (r.is('in') || (r.is('not') && r.list[r.i + 1]!.v === 'in'))) {
      const negated = r.eat('not')
      r.need('in')
      r.need('(')
      const list = r.list_(() => expression(r, 0, depth + 1))
      r.need(')')
      a = { k: 'in', a, list, negated }
    } else return a
  }
}

function unary(r: Reader, depth: number): Expr {
  if (depth > MAX_DEPTH) throw new SqlError('This expression is nested too deeply.')
  if (r.eat('-')) return { k: 'neg', a: unary(r, depth + 1) }
  if (r.eat('(')) {
    const e = expression(r, 0, depth + 1)
    r.need(')')
    return e
  }
  const t = r.next
  r.i++
  if (t.t === 'num') return { k: 'lit', v: Number(t.v) }
  if (t.t === 'str') return { k: 'lit', v: t.v }
  if (t.t === 'var') return { k: 'var', name: t.v }
  if (t.t === 'word') {
    if (t.v === 'true' || t.v === 'false') return { k: 'lit', v: t.v === 'true' }
    if (t.v === 'null') return { k: 'lit', v: null }
    if (!KEYWORDS.has(t.v) && !r.is('(')) return { k: 'col', name: t.v }
  }
  throw new SqlError(`Expected a value before "${t.v}".`)
}

export type Vars = Record<string, Value>

const INT_MAX = 2_147_483_647
const typeName = (v: Value) => (typeof v === 'number' ? 'a number' : typeof v === 'string' ? 'text' : 'true or false')

export function evaluate(e: Expr, row: Row | null, vars: Vars): Value {
  switch (e.k) {
    case 'lit':
      return e.v
    case 'col':
      if (!row || !Object.hasOwn(row, e.name)) throw new SqlError(`There is no column ${e.name} here.${row ? '' : ` For a saved value write :${e.name}.`}`)
      return row[e.name]!
    case 'var':
      if (!Object.hasOwn(vars, e.name)) throw new SqlError(`:${e.name} has no value yet.`)
      return vars[e.name]!
    case 'not': {
      const v = truth(evaluate(e.a, row, vars))
      return v === null ? null : !v
    }
    case 'neg': {
      const v = evaluate(e.a, row, vars)
      return v === null ? null : -number(v)
    }
    case 'isnull':
      return (evaluate(e.a, row, vars) === null) !== e.negated
    case 'in': {
      const a = evaluate(e.a, row, vars)
      if (a === null) return null
      let unknown = false
      for (const x of e.list) {
        const b = evaluate(x, row, vars)
        if (b === null) unknown = true
        else if (compare(a, b) === 0) return !e.negated
      }
      return unknown ? null : e.negated
    }
    case 'bin': {
      if (e.op === 'and' || e.op === 'or') {
        const a = truth(evaluate(e.a, row, vars))
        const stop = e.op === 'or'
        if (a === stop) return stop
        const b = truth(evaluate(e.b, row, vars))
        if (b === stop) return stop
        return a === null || b === null ? null : !stop
      }
      const a = evaluate(e.a, row, vars)
      const b = evaluate(e.b, row, vars)
      if (a === null || b === null) return null
      if (e.op === '||') return String(a) + String(b)
      if ('+-*/%'.includes(e.op)) return arithmetic(e.op, number(a), number(b))
      const c = compare(a, b)
      return { '=': c === 0, '<>': c !== 0, '<': c < 0, '<=': c <= 0, '>': c > 0, '>=': c >= 0 }[e.op]!
    }
  }
}

function arithmetic(op: string, a: number, b: number): number {
  if ((op === '/' || op === '%') && b === 0) throw new SqlError('Division by zero.')
  const v = op === '+' ? a + b : op === '-' ? a - b : op === '*' ? a * b : op === '/' ? Math.trunc(a / b) : a % b
  if (Math.abs(v) > INT_MAX) throw new SqlError('A number went past the range of a Postgres integer.')
  return v + 0
}

function number(v: Value): number {
  if (typeof v !== 'number') throw new SqlError(`Arithmetic needs numbers, not ${typeName(v)}.`)
  return v
}

export function truth(v: Value): boolean | null {
  if (v === null || typeof v === 'boolean') return v
  throw new SqlError(`A condition must be true or false, not ${typeName(v)}.`)
}

function compare(a: Value, b: Value): number {
  if (typeof a !== typeof b) throw new SqlError(`Cannot compare ${typeName(a)} with ${typeName(b)}.`)
  return a === b ? 0 : a! < b! ? -1 : 1
}

const rank = (e: Expr): number => (e.k === 'bin' ? LEVELS.findIndex((l) => l.includes(e.op)) : e.k === 'isnull' || e.k === 'in' ? 2 : e.k === 'not' ? 1.5 : 9)

/** Back to SQL, with brackets only where they change the meaning. */
export function print(e: Expr): string {
  const inside = (x: Expr, min: number) => (rank(x) < min ? `(${print(x)})` : print(x))
  switch (e.k) {
    case 'lit':
      return e.v === null ? 'NULL' : typeof e.v === 'string' ? `'${e.v.replace(/'/g, "''")}'` : String(e.v)
    case 'col':
      return e.name
    case 'var':
      return `:${e.name}`
    case 'not':
      return `NOT ${inside(e.a, 2)}`
    case 'neg':
      return `-${inside(e.a, 9)}`
    case 'isnull':
      return `${inside(e.a, 3)} IS ${e.negated ? 'NOT ' : ''}NULL`
    case 'in':
      return `${inside(e.a, 3)} ${e.negated ? 'NOT ' : ''}IN (${e.list.map(print).join(', ')})`
    case 'bin': {
      const r = rank(e)
      return `${inside(e.a, r === 2 ? 3 : r)} ${e.op.toUpperCase()} ${inside(e.b, r + 1)}`
    }
  }
}

export function walk(e: Expr, visit: (e: Expr) => void): void {
  visit(e)
  if (e.k === 'bin') [e.a, e.b].forEach((x) => walk(x, visit))
  else if (e.k === 'in') [e.a, ...e.list].forEach((x) => walk(x, visit))
  else if ('a' in e) walk(e.a, visit)
}

export function replaceVar(e: Expr, name: string, by: Expr): Expr {
  if (e.k === 'var') return e.name === name ? by : e
  if (e.k === 'bin') return { ...e, a: replaceVar(e.a, name, by), b: replaceVar(e.b, name, by) }
  if (e.k === 'in') return { ...e, a: replaceVar(e.a, name, by), list: e.list.map((x) => replaceVar(x, name, by)) }
  if ('a' in e) return { ...e, a: replaceVar(e.a, name, by) }
  return e
}
