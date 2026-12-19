import { LEVELS, LEVEL_NAME, SUMMARY_TEXT, summaryLine, type Fix, type Level, type Report } from '@interleave/core'
import { VERDICTS, count, countsText } from '../lib/view.ts'

export function Summary({ report, onUndo }: { report: Report; onUndo: (() => void) | null }) {
  return (
    <section className="panel summary" id="summary" aria-labelledby="summary-h">
      <h2 id="summary-h" tabIndex={-1}>{SUMMARY_TEXT[report.summary]}</h2>
      <p>{summaryLine(report)}</p>
      <div role="status">
        {onUndo && (
          <p className="inline-row">
            The repair is written into the scenario.
            <button type="button" className="link-btn" onClick={onUndo}>
              Undo
            </button>
          </p>
        )}
      </div>
    </section>
  )
}

const ABOUT: Record<Level, string> = {
  rc: "each statement sees the latest commits (Postgres's default)",
  rr: 'the whole transaction sees one moment',
  ser: 'refuses anything that could not happen one at a time',
}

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
                  <defs>
                    <pattern id={`stripes-${l}`} width="1.2" height="1" patternUnits="userSpaceOnUse">
                      <rect className="s-wrong" width="0.6" height="1" />
                    </pattern>
                  </defs>
                  <Segments shares={VERDICTS.map((v) => x.counts[v] / x.total)} stripes={`url(#stripes-${l})`} />
                </svg>
                <span className="level-counts">{countsText(x)}</span>
              </button>
            </li>
          )
        })}
      </ul>
      <p className="panel-note">
        {capped ? 'This scenario has too many situations to finish, so some orders are missing from these counts. ' : ''}These count the possible orders, not how often each one happens.
        {LEVELS.some((l) => report.levels![l].counts.refused) ? ' Refused: Postgres ends one transaction with an error and saves nothing from it.' : ''}
      </p>
    </section>
  )
}

const FILL = ['s-wrong', undefined, 's-refused', 's-same']

/** Shares as SVG widths: the page's CSP allows no inline styles. */
function Segments({ shares, stripes }: { shares: number[]; stripes: string }) {
  let x = 0
  return shares.map((w, i) => {
    const at = x
    x += w * 100
    return w ? <rect key={i} className={FILL[i]} fill={FILL[i] ? undefined : stripes} x={at} y={0} width={w * 100} height={1} /> : null
  })
}

export function Repairs({ report, onUse }: { report: Report; onUse: (f: Fix) => void }) {
  const holds = report.fixes.filter((f) => f.works)
  const fails = report.fixes.filter((f) => !f.works)
  if (!report.fixes.length) return null
  return (
    <section className="panel" id="repairs" aria-labelledby="repairs-h">
      <h2 id="repairs-h" className="panel-title">
        Repairs, each run over every order
      </h2>
      <ul className="repairs">
        {holds.map((f) => (
          <Repair key={f.id} fix={f} count={report.scenario!.txs.length} onUse={onUse} />
        ))}
      </ul>
      {fails.length > 0 && (
        <div className="no-help">
          <h3>Does not help</h3>
          {fails.map((f) => (
            <p key={f.id}>
              <strong>{f.title}:</strong> {count(f.result.counts.wrong + f.result.counts.stale)} of {count(f.result.total)} orders still go wrong.{f.level === 'rc' ? '' : ` ${f.why}`}
            </p>
          ))}
        </div>
      )}
    </section>
  )
}

function Repair({ fix: f, count: all, onUse }: { fix: Fix; count: number; onUse: (f: Fix) => void }) {
  const same = f.changed.length === all && f.changed.every((x) => x.steps.join() === f.changed[0]!.steps.join())
  const shown = same ? [{ name: all === 2 ? 'both transactions' : 'every transaction', steps: f.changed[0]!.steps }] : f.changed
  return (
    <li className="repair">
      <h3>{f.title}</h3>
      <p className="is-holds">
        {f.retries
          ? `Holds, with a retry: Postgres refuses ${count(f.result.counts.refused)} of ${count(f.result.total)} orders, and the application has to run the transaction again.`
          : `Holds: all ${count(f.result.total)} orders are correct, with no retry.`}
      </p>
      <p className="why">{f.why}</p>
      {shown.length > 0 && (
        <pre tabIndex={0} aria-label="Rewritten statements">
          {shown.map((x) => `-- ${x.name}\n${x.steps.join(';\n')};`).join('\n\n')}
        </pre>
      )}
      <button type="button" className="btn" onClick={() => onUse(f)}>
        {shown.length ? 'Write it into the scenario' : `Show ${LEVEL_NAME[f.level]}`}
      </button>
    </li>
  )
}
