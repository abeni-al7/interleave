import { describe, expect, it } from 'vitest'
import { EXAMPLES, analyze, applyFix, fromFragment, missed, replay, summaryLine, toFragment, type Report } from '../src/index.ts'

const by = Object.fromEntries(EXAMPLES.map((e) => [e.id, analyze(e.text)])) as Record<string, Report>
const held = (r: Report) => r.fixes.filter((f) => f.works).map((f) => `${f.id}${f.retries ? ' with retries' : ''}`)

describe('the examples', () => {
  it('loses a withdrawal at Read Committed and refuses it above', () => {
    const r = by.withdraw!
    expect(r.levels!.rc.outcomes[0]).toMatchObject({ verdict: 'wrong', pattern: 'lost-update', state: { accounts: [{ id: 1, balance: 20 }] } })
    expect(r.levels!.rr.counts.wrong).toBe(0)
    expect(held(r)).toEqual(['atomic', 'lock', 'rr with retries', 'ser with retries'])
    expect(r.fixes[0]!.changed[0]!.steps).toEqual(['UPDATE accounts SET balance = balance - 80 WHERE id = 1 AND balance >= 80', 'require :rows > 0'])
    expect(summaryLine(r)).toBe('12 of 14 orders at Read Committed give a result that running them one at a time never would. Repeatable Read stops it by refusing a transaction in 12 of 14 orders; your code must retry.')
  })

  it('finds write skew that only Serializable or a lock stops', () => {
    const r = by.oncall!
    expect(r.levels!.rr.outcomes[0]!.pattern).toBe('write-skew')
    expect(held(r)).toEqual(['lock', 'ser with retries'])
  })

  it('does not offer a row lock for rows that do not exist yet', () => {
    expect(by.booking!.levels!.rc.outcomes[0]!.pattern).toBe('phantom')
    expect(held(by.booking!)).toEqual(['ser with retries'])
  })

  it('finds the deadlock and an order of updates that avoids it', () => {
    expect(by.transfer!.summary).toBe('retry')
    expect(held(by.transfer!)).toEqual(['order'])
  })

  it('tells an impossible read from wrong data', () => {
    const r = by.report!
    expect(r.summary).toBe('stale')
    expect(r.levels!.rc.outcomes[0]!.pattern).toBe('read-skew')
    expect(held(r)).toContain('rr')
  })
})

describe('reading a scenario', () => {
  it.each([
    ['hello', 'Start with "setup:"'],
    ['setup:\n  create table t (id int);\ntransaction a:\n  select id from t;', 'two or three transactions'],
    ['setup:\n  create table t (id int);\ntransaction a:\n  select nope from t;\ntransaction b:\n  select id from t;', 't has no column nope'],
    ['setup:\n  create table t (id int);\ntransaction a:\n  begin;\ntransaction b:\n  select id from t;', 'BEGIN and COMMIT are added'],
    ['setup:\n  create table t (id int);\ntransaction a:\n  update t set id = :x;\ntransaction b:\n  select id from t;', ':x is used before it is set'],
    ['setup:\n  create table t (id int);\ntransaction a:\n  select id from t\ntransaction b:\n  select id from t;', 'no semicolon'],
    ['setup:\n  create table t (id int);\ntransaction a:\n  select id from t join u;\ntransaction b:\n  select id from t;', 'Joins, subqueries'],
  ])('explains %j', (text, message) => {
    expect(analyze(text).problems.map((p) => p.message).join('\n')).toContain(message)
  })

  it('survives a deeply nested expression', () => {
    const text = `setup:\n  create table t (id int);\ntransaction a:\n  select id from t where id = ${'('.repeat(5000)}1${')'.repeat(5000)};\ntransaction b:\n  select id from t;`
    expect(analyze(text).problems[0]!.message).toContain('nested too deeply')
  })
})

it('carries a scenario through a link', async () => {
  const text = EXAMPLES[1]!.text
  expect(await fromFragment(`#${await toFragment({ text })}`)).toEqual({ text })
})

describe('using a repair', () => {
  it('writes it into the scenario and then finds nothing wrong', () => {
    const text = EXAMPLES[0]!.text
    const next = applyFix(text, by.withdraw!.fixes[0]!)
    expect(next).toContain('create table accounts (id int primary key, balance int);')
    expect(next).toContain('UPDATE accounts SET balance = balance - 80 WHERE id = 1 AND balance >= 80;')
    expect(analyze(next)).toMatchObject({ summary: 'safe', problems: [] })
  })

  it('works for every repair that rewrites statements', () => {
    for (const e of EXAMPLES) for (const f of by[e.id]!.fixes.filter((x) => x.works && x.changed.length)) expect(analyze(applyFix(e.text, f)).summary, `${e.id} ${f.id}`).toBe('safe')
  })
})

it('says which change each read missed', () => {
  const { scenario, levels } = by.oncall!
  const { world } = replay(scenario!, 'rc', levels!.rc.outcomes[0]!.picks)
  const m = missed(scenario!, 'rc', world)
  expect(m).toHaveLength(2)
  expect(m.every((x) => world.events[x.read]!.kind === 'read' && world.events[x.write]!.kind === 'write')).toBe(true)
})
