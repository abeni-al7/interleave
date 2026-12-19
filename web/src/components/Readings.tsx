import { LEVELS, LEVEL_NAME, SUMMARY_TEXT, summaryLine, type Fix, type Level, type Report } from '@interleave/core'
import { VERDICTS, count, countsText } from '../lib/view.ts'

export function Summary({ report }: { report: Report }) {
  return (
    <section className="panel summary" id="summary" aria-labelledby="summary-h">
      <h2 id="summary-h">{SUMMARY_TEXT[report.summary]}</h2>
      <p>{summaryLine(report)}</p>
    </section>
  )
}

const ABOUT: Record<Level, string> = { rc: "Postgres's default", rr: 'one snapshot', ser: 'the strictest' }

export function Levels({ report, level, onLevel }: { report: Report; level: Level; onLevel: (l: Level) => void }) {
  const capped = LEVELS.some((l) => report.levels![l].capped)
  return (
    <section className="panel" id="levels" aria-labelledby="levels-h">
      <h2 id="levels-h" className="panel-title">
        Every order, at each isolation level
      </h2>
      <ul className="levels">
        {LEVELS.map((l) => {
          const x = report.levels![l]
          return (
            <li key={l}>
              <button type="button" className="level" aria-pressed={l === level} onClick={() => onLevel(l)}>
                <span>
                  <strong>{LEVEL_NAME[l]}</strong>
                  <small>{ABOUT[l]}</small>
                </span>
                <svg className="share-bar" width="100%" height="18" aria-hidden="true" preserveAspectRatio="none" viewBox="0 0 100 1">
                  <Segments shares={VERDICTS.map((v) => x.counts[v] / x.total)} />
                </svg>
                <span className="level-counts">{countsText(x)}</span>
              </button>
            </li>
          )
        })}
      </ul>
      <p className="panel-note">
        {capped ? 'This scenario has too many situations to finish, so some orders are missing from these counts. ' : ''}These count the possible orders, not how often each one happens.
      </p>
    </section>
  )
}

const FILL = ['s-wrong', 's-stale', 's-refused', 's-same']

/** Shares as SVG widths: the page's CSP allows no inline styles. */
function Segments({ shares }: { shares: number[] }) {
  let x = 0
  return shares.map((w, i) => {
    const at = x
    x += w * 100
    return w ? <rect key={i} className={FILL[i]} x={at} y={0} width={w * 100} height={1} /> : null
  })
}

export function Repairs({ report, onUse }: { report: Report; onUse: (f: Fix) => void }) {
  if (!report.fixes.length) return null
  const all = report.scenario!.txs.length
  return (
    <section className="panel" id="repairs" aria-labelledby="repairs-h">
      <h2 id="repairs-h" className="panel-title">
        Repairs, each run over every order
      </h2>
      <ul className="repairs">
        {report.fixes.map((f) => {
          const c = f.result.counts
          const same = f.changed.length === all && f.changed.every((x) => x.steps.join() === f.changed[0]!.steps.join())
          return (
            <li key={f.id} className="repair">
              <h3>{f.title}</h3>
              <p className={f.works ? 'is-holds' : 'is-fails'}>
                {!f.works
                  ? `Does not hold: ${count(c.wrong + c.stale)} of ${count(f.result.total)} orders still go wrong.`
                  : f.retries
                    ? `Holds, with a retry: Postgres refuses ${count(c.refused)} of ${count(f.result.total)} orders, and the application has to run the transaction again.`
                    : `Holds: all ${count(f.result.total)} orders are correct, with no retry.`}
              </p>
              <p className="why">{f.why}</p>
              {f.works && f.changed.length > 0 && (
                <pre tabIndex={0} aria-label="Rewritten statements">
                  {(same ? [{ name: all === 2 ? 'both transactions' : 'every transaction', steps: f.changed[0]!.steps }] : f.changed).map((x) => `-- ${x.name}\n${x.steps.join(';\n')};`).join('\n\n')}
                </pre>
              )}
              <button type="button" className="btn" onClick={() => onUse(f)}>
                {f.works && f.changed.length ? 'Write it into the scenario' : `Show ${LEVEL_NAME[f.level]}`}
              </button>
            </li>
          )
        })}
      </ul>
    </section>
  )
}
