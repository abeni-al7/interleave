import { LEVEL_NAME, PATTERN_TEXT, oneAtATime, readsIn, type Level, type Outcome, type Row, type Scenario } from '@interleave/core'
import { VERDICT_WORD, count, dataRows, endingText, readsShown, refusedText, whyWrong, type DataRow, type Lane, type Line } from '../lib/view.ts'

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
  const held = lines.some((l) => l.lanes.some((x) => x.held))
  const waits = lines.some((l) => l.lanes.some((x) => x.waits))
  return (
    <section className="panel" id="register" aria-labelledby="register-h">
      <h2 id="register-h" tabIndex={-1} className="panel-title">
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
      {ending.verdict === 'refused' && <p className="register-intro">{refusedText(lines, names)}</p>}
      <div className="register-box">
        {(held || waits) && <p className="lane-names">Locks, left to right: {names.join(', ')}</p>}
        <table className={`register has-${names.length}`}>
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
                <td key={n} className="r-tx" />
              ))}
              <td className="r-data">
                <span className="r-label">Start</span>
                <Columns scenario={scenario} />
                <Data rows={dataRows(scenario.rows, null)} tables={scenario.tables.length} />
              </td>
            </tr>
            {lines.map((l) => (
              <tr key={l.n} id={`line-${l.n}`} tabIndex={-1} className={lit === l.n ? 'is-lit' : undefined}>
                <td className="r-n mono">{l.n}</td>
                {names.map((name, i) => (
                  <td key={name} className="r-tx">
                    <LaneBars lane={l.lanes[i]!} />
                    {i === l.tx && (
                      <div className="r-entry">
                        <Entry line={l} name={name} names={names} bad={bad} onLine={onLine} />
                      </div>
                    )}
                  </td>
                ))}
                <td className="r-data">
                  {l.data && (
                    <>
                      <span className="r-label">Committed data</span>
                      <Data rows={l.data} tables={scenario.tables.length} />
                    </>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {(held || waits) && (
        <ul className="register-key">
          {held && (
            <li>
              <span className="lane is-held" aria-hidden="true" /> holds a row lock
            </li>
          )}
          {waits && (
            <li>
              <span className="lane is-waits" aria-hidden="true" /> waits for one
            </li>
          )}
        </ul>
      )}
      <Ends scenario={scenario} level={level} ending={ending} bad={bad} names={names} />
    </section>
  )
}

const LaneBars = ({ lane }: { lane: Lane }) => (
  <span className="r-lanes" aria-hidden="true">
    {lane.held && <span className="lane is-held" />}
    {lane.waits && <span className="lane is-waits" />}
  </span>
)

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
            {m.when === 'later' ? `Read too early: ${names[m.tx]} changes this at ` : `Does not see ${names[m.tx]}'s change at `}
            <button type="button" className="line-btn mono" onClick={() => onLine(m.n)}>
              line {m.n}
            </button>
            {m.when === 'open' && ', not committed yet'}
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
function Ends({ scenario, level, ending, bad, names }: { scenario: Scenario; level: Level; ending: Outcome; bad: boolean; names: string[] }) {
  const serial = oneAtATime(scenario)
  const own = readsIn(scenario, level, ending.picks)
  const first = (orders: number[][]) => (orders.length > 1 ? (names.length === 2 ? 'in either order' : `${orders.length} of the sequences`) : `${orders[0]!.map((i) => names[i]).slice(0, -1).join(', then ')} first`)
  const reads = (r: typeof own) => {
    const text = readsShown(ending, r, serial, names, own)
    return text && <p>{text}</p>
  }
  const data = (state: Record<string, Row[]>) => <Data rows={dataRows(state, null)} tables={scenario.tables.length} />
  return (
    <div className="register-end">
      {bad && <p>{whyWrong(ending, serial, names)}</p>}
      <dl className="ends">
        <div className={bad ? 'is-bad' : undefined}>
          <dt>
            This order: {endingText(ending, names)}
          </dt>
          <dd>
            {reads(own)}
            {data(ending.state)}
          </dd>
        </div>
        {serial.map((x, i) => (
            <div key={i}>
              <dt>
                One at a time, {first(x.orders)}: {endingText(x, names)}
              </dt>
              <dd>
                {reads(x.reads)}
                {data(x.state)}
              </dd>
            </div>
        ))}
      </dl>
    </div>
  )
}
