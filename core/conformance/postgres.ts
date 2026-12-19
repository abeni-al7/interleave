// Checks the model against a real Postgres: the same orders, one connection per transaction, the same results.
//
//   PG_URL=postgres://postgres@localhost:5432/postgres node conformance/postgres.ts [seed] [random scenarios] [seconds]
//
// It creates and drops its own databases called interleave_check_*, so point it at a throwaway server.
// Read Committed and Repeatable Read must agree exactly. At Serializable, Postgres may refuse more than the
// model, because it can track reads by page; there the check is that nothing it commits is wrong.

import pg from 'pg'
import { EXAMPLES, LEVELS, judge, orders, printStatement, readScenario, replaceVar, serialResults, stateKey, evaluate, truth } from '../src/index.ts'
import type { Expr, Level, Result, Row, Scenario, Statement, Status, Value, Vars } from '../src/index.ts'
import { randomScenario } from './random.ts'

const url = process.env.PG_URL
if (!url) {
  console.error('Set PG_URL to a throwaway Postgres server.')
  process.exit(2)
}
const seed = Number(process.argv[2] ?? 1)
const randomCount = Number(process.argv[3] ?? 60)
const deadline = Date.now() + Number(process.argv[4] ?? 50) * 1000
const WORKERS = 6
const PER_SCENARIO = 12

pg.types.setTypeParser(20, Number)

const ISOLATION: Record<Level, string> = { rc: 'READ COMMITTED', rr: 'REPEATABLE READ', ser: 'SERIALIZABLE' }

/** The statement as the application would send it, with its saved values filled in. */
function bound(q: Statement, vars: Vars): string {
  const fill = (e: Expr): Expr => Object.entries(vars).reduce<Expr>((x, [name, v]) => replaceVar(x, name, { k: 'lit', v }), e)
  const copy = structuredClone(q)
  if ('where' in copy && copy.where) copy.where = fill(copy.where)
  if (copy.k === 'update') copy.set.forEach((x) => (x.e = fill(x.e)))
  if (copy.k === 'insert') copy.rows = copy.rows.map((r) => r.map(fill))
  if (copy.k === 'select') {
    copy.into = null
    if (copy.items !== '*') copy.items.forEach((i) => i.e && (i.e = fill(i.e)))
  }
  return printStatement(copy)
}

interface Session {
  client: pg.Client
  pid: number
  pc: number
  vars: Vars
  status: Status
  seen: Value[][]
  busy: Promise<void> | null
  deadlock: boolean
}

class Bench {
  admin!: pg.Client
  sessions: Session[] = []

  async open(db: string): Promise<void> {
    const connect = async () => {
      const client = new pg.Client({ connectionString: Object.assign(new URL(url!), { pathname: `/${db}` }).toString() })
      client.on('error', () => {})
      await client.connect()
      return client
    }
    this.admin = await connect()
    for (let i = 0; i < 3; i++) {
      const client = await connect()
      await client.query(`SET deadlock_timeout = '150ms'`)
      const { rows } = await client.query('SELECT pg_backend_pid() AS pid')
      this.sessions.push({ client, pid: rows[0].pid, pc: 0, vars: {}, status: 'running', seen: [], busy: null, deadlock: false })
    }
  }

  async close(): Promise<void> {
    await Promise.all([this.admin, ...this.sessions.map((x) => x.client)].map((c) => c.end()))
  }

  async run(s: Scenario, level: Level, picks: number[]): Promise<Result & { deadlock: boolean }> {
    const ddl = s.tables.map((t) => {
      const cols = t.columns.map((c) => `${c.name} ${c.type}${c.notNull ? ' NOT NULL' : ''}`)
      return `DROP TABLE IF EXISTS ${t.name}; CREATE TABLE ${t.name} (${[...cols, ...t.unique.map((u) => `UNIQUE (${u.join(', ')})`)].join(', ')});`
    })
    const rows = s.tables.flatMap((t) => s.rows[t.name]!.map((r) => `INSERT INTO ${t.name} VALUES (${Object.values(r).map((v) => (typeof v === 'string' ? `'${v}'` : String(v))).join(', ')});`))
    await this.admin.query([...ddl, ...rows].join('\n'))
    const active = this.sessions.slice(0, s.txs.length)
    for (const x of active) {
      Object.assign(x, { pc: 0, vars: {}, status: 'running', seen: [], busy: null, deadlock: false })
      await x.client.query(`BEGIN ISOLATION LEVEL ${ISOLATION[level]}`)
    }
    const move = async (x: Session) => {
      x.busy = this.step(x, s.txs[active.indexOf(x)]!.steps).finally(() => (x.busy = null))
      await this.settle(active)
    }
    const canMove = (x: Session) => x.status === 'running' && !x.busy
    // When Postgres takes another path than the model, carry on with whoever can move, so there is a result to judge.
    for (const i of picks) if (canMove(active[i]!)) await move(active[i]!)
    for (let x = active.find(canMove); x; x = active.find(canMove)) await move(x)
    const state: Record<string, Row[]> = {}
    for (const t of s.tables) state[t.name] = (await this.admin.query(`SELECT * FROM ${t.name}`)).rows
    return { state, statuses: active.map((x) => x.status), seen: active.map((x) => x.seen), deadlock: active.some((x) => x.deadlock) }
  }

  /** Wait until every session is done with its statement or waiting for a lock that is not a deadlock. */
  async settle(active: Session[]): Promise<void> {
    for (;;) {
      const busy = active.filter((x) => x.busy)
      if (!busy.length) return
      const { rows } = await this.admin.query('SELECT pid, pg_blocking_pids(pid) AS by FROM unnest($1::int[]) AS pid', [busy.map((x) => x.pid)])
      const by = new Map<number, number[]>(rows.map((r: { pid: number; by: number[] }) => [r.pid, r.by]))
      const still = active.filter((x) => x.busy)
      const loops = (pid: number) => {
        const seen = new Set<number>()
        const todo = [...(by.get(pid) ?? [])]
        while (todo.length) {
          const p = todo.pop()!
          if (p === pid) return true
          if (!seen.has(p)) {
            seen.add(p)
            todo.push(...(by.get(p) ?? []))
          }
        }
        return false
      }
      const idle = new Set(active.filter((x) => !x.busy).map((x) => x.pid))
      // A blocker that is idle between statements is a real wait. One that is busy itself may be about to finish.
      const parked = (x: Session): boolean => {
        const b = by.get(x.pid) ?? []
        return b.length > 0 && !loops(x.pid) && b.every((p) => idle.has(p) || ((by.get(p)?.length ?? 0) > 0 && !loops(p)))
      }
      if (still.length && still.length === busy.length && still.every(parked)) return
    }
  }

  async step(x: Session, steps: Scenario['txs'][number]['steps']): Promise<void> {
    const stop = async (status: Status) => {
      await x.client.query('ROLLBACK')
      x.status = status
    }
    try {
      const st = steps[x.pc]
      if (!st) {
        await x.client.query('COMMIT')
        x.status = 'committed'
        return
      }
      if (st.k === 'sql') {
        const r = await x.client.query({ text: bound(st.sql, x.vars), rowMode: 'array' })
        x.vars.rows = r.rowCount ?? 0
        if (st.sql.k === 'select') {
          x.seen.push(...(r.rows as Value[][]), ['end', r.rows.length])
          if (st.sql.into) x.vars[st.sql.into] = (r.rows as Value[][])[0]?.[0] ?? null
        }
        x.pc++
      }
      for (let next = steps[x.pc]; next?.k === 'require'; next = steps[++x.pc]) if (truth(evaluate(next.e, null, x.vars)) !== true) return await stop('declined')
    } catch (e) {
      const code = (e as { code?: string }).code
      x.deadlock = code === '40P01'
      await stop(code === '40001' || code === '40P01' ? 'refused' : 'failed')
    }
  }
}

interface Job {
  name: string
  s: Scenario
  level: Level
  picks: number[]
  result: Result
}

const random = (() => {
  let x = seed * 2654435761
  return () => {
    x = (x + 0x6d2b79f5) | 0
    let t = Math.imul(x ^ (x >>> 15), 1 | x)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
})()

const jobs: Job[] = []
const scenarios = [...EXAMPLES.map((e) => [e.id, e.text] as const), ...Array.from({ length: randomCount }, (_, i) => [`random ${seed}.${i}`, randomScenario(random)] as const)]
const texts = new Map(scenarios)
scenarios.forEach(([name, text], k) => {
  const { scenario, problems } = readScenario(text)
  if (!scenario) throw new Error(`${name}: ${JSON.stringify(problems)}\n${text}`)
  for (const level of LEVELS) {
    let all = [...orders(scenario, level)]
    if (k >= EXAMPLES.length) all = all.map((o) => ({ o, r: random() })).sort((a, b) => a.r - b.r).slice(0, PER_SCENARIO).map((x) => x.o)
    jobs.push(...all.map((o) => ({ name, s: scenario, level, ...o })))
  }
})

const root = new pg.Client({ connectionString: url })
await root.connect()
const count = { checked: 0, refusedMore: 0, otherVictim: 0 }
const failures: string[] = []
const total = jobs.length

await Promise.all(
  Array.from({ length: WORKERS }, async (_, n) => {
    const db = `interleave_check_${seed}_${n}`
    await root.query(`DROP DATABASE IF EXISTS ${db}`)
    for (;;)
      try {
        await root.query(`CREATE DATABASE ${db}`)
        break
      } catch (e) {
        if ((e as { code?: string }).code !== '55006') throw e
      }
    const bench = new Bench()
    await bench.open(db)
    for (let job = jobs.shift(); job && Date.now() < deadline; job = jobs.shift()) {
      const real = await bench.run(job.s, job.level, job.picks)
      count.checked++
      const same = stateKey(real.state) === stateKey(job.result.state) && JSON.stringify([real.statuses, real.seen]) === JSON.stringify([job.result.statuses, job.result.seen])
      if (same) continue
      const safe = ['same', 'refused'].includes(judge(real, serialResults(job.s)))
      if (job.level === 'ser' && safe) count.refusedMore++
      // Which transaction a deadlock cancels depends on whose timer fires first; the model picks the longest waiter.
      else if (real.deadlock && job.result.statuses.includes('refused')) count.otherVictim++
      else failures.push(`${job.name} at ${job.level}, order ${job.picks.join('')}\n  model ${JSON.stringify(job.result)}\n  real  ${JSON.stringify(real)}\n${texts.get(job.name)}`)
    }
    await bench.close()
    await root.query(`DROP DATABASE ${db}`)
  }),
)
await root.end()
console.log(`${count.checked} of ${total} orders run on Postgres: ${failures.length} disagree; ${count.refusedMore} at Serializable ended differently and safely; ${count.otherVictim} deadlocks cancelled another transaction.`)
for (const f of failures.slice(0, 3)) console.log(`\n${f}`)
process.exit(failures.length ? 1 : 0)
