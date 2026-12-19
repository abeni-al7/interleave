import { forwardRef, useRef, useState } from 'react'
import { INPUT_LIMIT, type Problem } from '@interleave/core'

interface Props {
  value: string
  problems: Problem[]
  onChange: (v: string) => void
  onLine: (line: number) => void
}

export const ScenarioPanel = forwardRef<HTMLTextAreaElement, Props>(function ScenarioPanel({ value, problems, onChange, onLine }, ref) {
  const file = useRef<HTMLInputElement>(null)
  const [refused, setRefused] = useState('')
  const read = async (f: File | undefined) => {
    if (!f) return
    if (f.size > INPUT_LIMIT) return setRefused(`${f.name} is over ${INPUT_LIMIT / 1000} KB. Keep only the statements that matter.`)
    setRefused('')
    onChange(await f.text())
  }
  return (
    <section
      className="panel p-scenario"
      aria-labelledby="scenario-h"
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault()
        void read(e.dataTransfer.files[0])
      }}
    >
      <h2 id="scenario-h" className="panel-title">
        Scenario
      </h2>
      <div className="panel-body">
        <textarea ref={ref} id="scenario-input" className="code-input" rows={Math.min(Math.max(value.split('\n').length + 1, 10), 19)} aria-label="Scenario" spellCheck={false} autoCapitalize="off" autoCorrect="off" wrap="off" value={value} onChange={(e) => onChange(e.target.value)} aria-describedby="scenario-hint" />
        <p id="scenario-hint" className="hint">
          <span className="mono">name = select …</span> keeps a result, and <span className="mono">require</span> rolls back when the check fails. <span className="mono">:rows</span> is how many rows the last statement touched. BEGIN and COMMIT are added. Drop a file here or{' '}
          <button type="button" className="link-btn" onClick={() => file.current?.click()}>
            choose one
          </button>
          .
        </p>
        <input ref={file} type="file" hidden onChange={(e) => void read(e.target.files?.[0])} />
        {refused && (
          <p className="form-error" role="alert">
            {refused}
          </p>
        )}
        {problems.length > 0 && <ProblemList problems={problems} onLine={onLine} />}
      </div>
    </section>
  )
})

export function ProblemList({ problems, onLine }: { problems: Problem[]; onLine: (line: number) => void }) {
  return (
    <ul className="problems" role="status" aria-label="Problems reading the scenario">
      {problems.slice(0, 8).map((p, i) => (
        <li key={i}>
          <button type="button" className="line-btn mono" onClick={() => onLine(p.line)}>
            line {p.line}
          </button>
          <span>{p.message}</span>
        </li>
      ))}
      {problems.length > 8 && <li>{problems.length - 8} more.</li>}
    </ul>
  )
}
