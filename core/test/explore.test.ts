import { describe, expect, it } from 'vitest'
import { EXAMPLES, LEVELS, explore, judge, orders, readScenario, replay, serialResults, type Verdict } from '../src/index.ts'
import { randomScenario } from '../conformance/random.ts'

const numbers = (seed: number) => () => {
  seed = (seed * 48271) % 2147483647
  return seed / 2147483647
}
const random = numbers(77)
const texts = [...EXAMPLES.map((e) => e.text), ...Array.from({ length: 40 }, () => randomScenario(random))]

describe('merging equal situations', () => {
  it('counts exactly what running every order one by one counts', () => {
    for (const text of texts) {
      const s = readScenario(text).scenario!
      for (const level of LEVELS) {
        const serial = serialResults(s)
        const counts: Record<Verdict, number> = { same: 0, refused: 0, stale: 0, wrong: 0 }
        for (const o of orders(s, level)) counts[judge(o.result, serial)]++
        expect(explore(s, level).counts, `${level}\n${text}`).toEqual(counts)
      }
    }
  })

  it('gives an order that really ends that way', () => {
    for (const text of texts) {
      const s = readScenario(text).scenario!
      for (const level of LEVELS)
        for (const o of explore(s, level).outcomes) {
          const w = replay(s, level, o.picks).world
          expect(w.txs.map((t) => t.status)).toEqual(o.statuses)
        }
    }
  })
})

it('never lets a wrong result commit at Serializable', () => {
  for (const text of texts) expect(explore(readScenario(text).scenario!, 'ser').counts).toMatchObject({ wrong: 0, stale: 0 })
})
