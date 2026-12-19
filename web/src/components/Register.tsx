import { LEVEL_NAME, PATTERN_TEXT, oneAtATime, type Level, type Outcome, type Row, type Scenario } from '@interleave/core'
import { VERDICT_WORD, count, dataRows, endingText, whyWrong, type DataRow, type Lane, type Line } from '../lib/view.ts'

const ENDINGS_SHOWN = 8

interface Props {
  scenario: Scenario
  level: Level
  endings: Outcome[]
  ending: Outcome
  lines: Line[]
  lit: number | null
  onEnding: (n: number) => void
  onLine: (n: number) => void
}

/** The signature: one order written down like a signal box's train register. */
export function Register({ scenario, level, endings, ending, lines, lit, onEnding, onLine }: Props) {
  const names = scenario.txs.map((t) => t.name)
  const bad = ending.verdict === 'wrong' || ending.verdict === 'stale'
  const locks = new Set(lines.flatMap((l) => l.lanes))
  return (
    <section className="panel" id="register" aria-labelledby="register-h">
      <h2 id="register-h" className="panel-title">
        One order at {LEVEL_NAME[level]}, line by line
      </h2>
      <ul className="endings" aria-label="Endings">
        {endings.slice(0, ENDINGS_SHOWN).map((o, n) => (
          <li key={n}>
            <button type="button" className={`ending${o.pattern ? ' is-bad' : ''}`} aria-pressed={o === ending} onClick={() => onEnding(n)}>
              <strong>{VERDICT_WORD[o.verdict]}</strong> in {count(o.count)} {o.count === 1 ? 'order' : 'orders'}
              <br />
              {endingText(o, names)}
            </button>
          </li>
        ))}
      </ul>
      {ending.pattern && (
        <p className="register-intro">
          <strong>{PATTERN_TEXT[ending.pattern].name}.</strong> {PATTERN_TEXT[ending.pattern].what}
        </p>
      )}
      <div className="register-box">
        <table className="register">
          <thead>
            <tr>
              <th scope="col" className="r-n">
                No.
              </th>
              {names.map((n) => (
                <th key={n} scope="col" className="r-tx">
                  {n}
                </th>
              ))}
              <th scope="col" className="r-data">
                Committed data
              </th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td className="r-n mono">0</td>
              {names.map((n) => (
                <td key={n} className="r-tx is-idle" />
              ))}
              <td className="r-data">
                <Columns scenario={scenario} />
                <Data rows={dataRows(scenario.rows, null)} tables={scenario.tables.length} />
              </td>
            </tr>
            {lines.map((l) => (
              <tr key={l.n} id={`line-${l.n}`} tabIndex={-1} className={lit === l.n ? 'is-lit' : undefined}>
                <td className="r-n mono">{l.n}</td>
                {names.map((name, i) => (
                  <td key={name} className={`r-tx${i === l.tx ? '' : ' is-idle'}`}>
                    <LaneBar lane={l.lanes[i]!} />
                    {i === l.tx && <Entry line={l} name={name} names={names} bad={bad} onLine={onLine} />}
                  </td>
                ))}
                <td className="r-data">{l.data && <Data rows={l.data} tables={scenario.tables.length} />}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {(locks.has('held') || locks.has('waits')) && (
        <ul className="register-key">
          {locks.has('held') && (
            <li>
              <LaneBar lane="held" /> holds a row lock
            </li>
          )}
          {locks.has('waits') && (
            <li>
              <LaneBar lane="waits" /> waits for one
            </li>
          )}
        </ul>
      )}
      <Ends scenario={scenario} ending={ending} bad={bad} names={names} />
    </section>
  )
}

const LaneBar = ({ lane }: { lane: Lane }) => (lane === 'none' ? null : <span className={`lane is-${lane}`} aria-hidden="true" />)

function Entry({ line, name, names, bad, onLine }: { line: Line; name: string; names: string[]; bad: boolean; onLine: (n: number) => void }) {
  const stop = ['declined', 'refused', 'failed'].includes(line.kind)
  return (
    <>
      <span className="r-who">{name}</span>
      <code className="r-statement">{line.statement}</code>
      {line.kind !== 'commit' && <p className={`r-said${stop ? ' is-stop' : ''}`}>{line.said}</p>}
      {line.checks.map((c, i) => (
        <p key={i} className="r-said">
          <code className="r-statement">{c}</code> passes
        </p>
      ))}
      {bad &&
        line.misses.map((m) => (
          <p key={m.n} className="r-miss">
            Does not see {names[m.tx]}'s change,{' '}
            <button type="button" className="line-btn mono" onClick={() => onLine(m.n)}>
              line {m.n}
            </button>
          </p>
        ))}
    </>
  )
}

/** Names the values once, at the top of the column. */
const Columns = ({ scenario }: { scenario: Scenario }) => (
  <ul className="r-rows r-columns">
    {scenario.tables.map((t) => (
      <li key={t.name}>
        {scenario.tables.length > 1 ? `${t.name}: ` : ''}({t.columns.map((c) => c.name).join(', ')})
      </li>
    ))}
  </ul>
)

function Data({ rows, tables }: { rows: DataRow[]; tables: number }) {
  if (!rows.length) return <span className="r-said">no rows</span>
  return (
    <ul className="r-rows">
      {rows.map((r, i) => (
        <li key={i} className={r.changed ? 'is-changed' : undefined}>
          {tables > 1 ? `${r.table}: ` : ''}
          {r.text}
        </li>
      ))}
    </ul>
  )
}

/** Where this order ends, beside every way it can end when nothing overlaps. */
function Ends({ scenario, ending, bad, names }: { scenario: Scenario; ending: Outcome; bad: boolean; names: string[] }) {
  const serial = oneAtATime(scenario)
  const data = (state: Record<string, Row[]>) => <Data rows={dataRows(state, null)} tables={scenario.tables.length} />
  return (
    <div className="register-end">
      {bad && <p>{whyWrong(ending, serial, names)}</p>}
      <dl className="ends">
        <div className={bad ? 'is-bad' : undefined}>
          <dt>
            This order: {endingText(ending, names)}
          </dt>
          <dd>{data(ending.state)}</dd>
        </div>
        {serial.map((x, i) => (
            <div key={i}>
              <dt>
                One at a time, {names[x.order[0]!]} first: {endingText(x, names)}
              </dt>
              <dd>{data(x.state)}</dd>
            </div>
        ))}
      </dl>
    </div>
  )
}
