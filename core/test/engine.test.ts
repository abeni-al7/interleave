import { describe, expect, it } from 'vitest'
import { explore, replay, type Level } from '../src/index.ts'
import { readScenario } from '../src/scenario.ts'

const SETUP = `setup:
  create table t (id int primary key, v int, g int);
  insert into t values (1, 1, 0), (2, 2, 0), (3, 3, 1);
`
const read = (body: string) => {
  const { scenario, problems } = readScenario(SETUP + body)
  if (!scenario) throw new Error(JSON.stringify(problems))
  return scenario
}
const end = (body: string, level: Level, picks: number[]) => {
  const w = replay(read(body), level, picks).world
  return { statuses: w.txs.map((t) => t.status), kinds: w.events.map((e) => `${e.tx}${e.kind}`) }
}

const ADD = `
transaction a:
  update t set v = v + 10 where id = 1;
transaction b:
  update t set v = v + 100 where id = 1;
`

describe('writes to the same row', () => {
  it('waits, then works on the new version at Read Committed', () => {
    const s = read(ADD)
    const w = replay(s, 'rc', [0, 1, 0, 1]).world
    expect(w.events.map((e) => `${e.tx}${e.kind}`)).toEqual(['0write', '1wait', '0commit', '1write', '1commit'])
    expect(w.events.at(-1)!.committed.t!.find((r) => r.id === 1)!.v).toBe(111)
  })

  it('refuses the second writer at Repeatable Read', () => {
    expect(end(ADD, 'rr', [0, 1, 0])).toEqual({ statuses: ['committed', 'refused'], kinds: ['0write', '1wait', '0commit', '1refused'] })
  })

  it('breaks a deadlock by cancelling the transaction that waited longest', () => {
    const body = `
transaction a:
  update t set v = 0 where id = 1;
  update t set v = 0 where id = 2;
transaction b:
  update t set v = 9 where id = 2;
  update t set v = 9 where id = 1;
`
    expect(end(body, 'rc', [0, 1, 0, 1, 1]).statuses).toEqual(['refused', 'committed'])
  })
})

// Both of these were found by running random scenarios on Postgres 17 (conformance/postgres.ts).
describe('details that only a real Postgres shows', () => {
  it('keeps a row locked when it stopped matching while the statement waited', () => {
    const body = `
transaction a:
  update t set g = 1 where id = 1;
transaction b:
  update t set v = 50 where id = 1 and g = 0;
  select v from t where id = 2;
transaction c:
  delete from t where id = 1;
`
    const { kinds } = end(body, 'rc', [0, 1, 0, 2])
    expect(kinds).toEqual(['0write', '1wait', '0commit', '1write', '2wait'])
  })

  it('sets :rows to the rows returned, so a count always returns one', () => {
    const body = `
transaction a:
  n = select count(*) from t where id = 99;
  require :rows = 1;
transaction b:
  select v from t where id = 1;
`
    expect(explore(read(body), 'rc').outcomes[0]!.statuses).toEqual(['committed', 'committed'])
  })
})

describe('unique keys', () => {
  const body = `
transaction a:
  insert into t values (9, 0, 0);
transaction b:
  insert into t values (9, 1, 1);
`
  it('waits for an unfinished insert of the same key, then fails', () => {
    expect(end(body, 'rc', [0, 1, 0])).toEqual({ statuses: ['committed', 'failed'], kinds: ['0write', '1wait', '0commit', '1failed'] })
  })

  it('counts the failure as correct: it also happens one at a time', () => {
    expect(explore(read(body), 'rc').counts).toMatchObject({ wrong: 0, stale: 0 })
  })
})
