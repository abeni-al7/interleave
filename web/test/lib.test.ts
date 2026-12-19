import { describe, expect, it } from 'vitest'
import { EXAMPLES, analyze, oneAtATime, readsIn, type Level } from '@interleave/core'
import { buildPrompt, citations } from '../src/lib/explain.ts'
import { countsText, dataRows, endingText, readsShown, register, whyWrong } from '../src/lib/view.ts'

const report = (id: string) => analyze(EXAMPLES.find((e) => e.id === id)!.text)
const page = (id: string, level: Level, n = 0) => {
  const r = report(id)
  return register(r.scenario!, level, r.levels![level].outcomes[n]!)
}

describe('the register', () => {
  it('writes the lost withdrawal down line by line', () => {
    const lines = page('withdraw', 'rc')
    expect(lines.map((l) => [l.n, l.tx, l.kind])).toEqual([[1, 0, 'read'], [2, 1, 'read'], [3, 1, 'write'], [4, 1, 'commit'], [5, 0, 'write'], [6, 0, 'commit']])
    expect(lines[0]).toMatchObject({ said: 'returns 100', checks: ['require :bal >= 80'], misses: [{ n: 3, tx: 1, when: 'later' }] })
    expect(lines[1]!.misses).toEqual([])
    expect(lines[3]!.data).toEqual([{ table: 'accounts', text: '(1, 20)', changed: true }])
  })

  it('draws a lock from the write to the commit, and the wait beside it', () => {
    const r = report('withdraw')
    const n = r.levels!.rr.outcomes.findIndex((o) => o.verdict === 'refused')
    const lines = register(r.scenario!, 'rr', r.levels!.rr.outcomes[n]!)
    const write = lines.find((l) => l.kind === 'write')!
    const commit = lines.find((l) => l.kind === 'commit')!
    expect(write.lanes[write.tx]!.held).toBe(true)
    expect(commit.lanes[write.tx]!.held).toBe(true)
    expect(lines.at(-1)!.said).toContain('could not serialize access')
  })
})

it('shows both sides of a deadlock holding and waiting', () => {
  const r = report('transfer')
  const o = r.levels!.rc.outcomes.find((x) => x.verdict === 'refused')!
  const lines = register(r.scenario!, 'rc', o)
  expect(lines.some((l) => l.lanes.every((x) => x.held && x.waits))).toBe(true)
  expect(lines.find((l) => l.kind === 'wait')!.said).toContain('still holding its own row lock')
})

it('compares the reads when the data is right and the reads are not', () => {
  const r = report('report')
  const s = r.scenario!
  const o = r.levels!.rc.outcomes[0]!
  const own = readsIn(s, 'rc', o.picks)
  const serial = oneAtATime(s)
  const names = s.txs.map((t) => t.name)
  expect([own, ...serial.map((x) => x.reads)].map((x) => readsShown(o, x, serial, names, own)).sort()).toEqual(['report reads 100, then 100', 'report reads 100, then 150', 'report reads 50, then 150'])
})

it('marks only rows that changed', () => {
  expect(dataRows({ t: [{ id: 1, v: 1 }, { id: 2, v: 5 }] }, { t: [{ id: 1, v: 1 }, { id: 2, v: 2 }] }).map((r) => r.changed)).toEqual([false, true])
})

it('puts counts and endings into words', () => {
  const r = report('withdraw')
  expect(countsText(r.levels!.rc)).toBe('12 wrong, 2 correct')
  expect(endingText({ statuses: ['committed', 'declined'] }, ['phone', 'laptop'])).toBe('phone commits, laptop declines')
})

it('says why an ending is wrong', () => {
  const why = (id: string) => {
    const r = report(id)
    return whyWrong(r.levels!.rc.outcomes[0]!, oneAtATime(r.scenario!), r.scenario!.txs.map((t) => t.name))
  }
  expect(why('withdraw')).toBe('The data looks the same, but here both commit. One at a time, one of them always declines.')
  expect(why('booking')).toBe('One at a time, the data never ends like this.')
  expect(why('report')).toContain('The data is right, but')
})

describe('explain', () => {
  it('sends the order with its lines and only repairs that hold', () => {
    const r = report('oncall')
    const o = r.levels!.rr.outcomes[0]!
    const p = buildPrompt(r, 'rr', o, register(r.scenario!, 'rr', o))
    expect(p).toContain('L1 ana:')
    expect(p).toContain('Run at Serializable')
    expect(p).not.toContain('Run at Repeatable Read')
  })

  it('separates real citations from invented ones', () => {
    expect(citations('[L2] and L40', 6)).toEqual({ known: [2], unknown: [40] })
  })
})
