import { ChevronDown, FileText, Link2, MessageSquareText } from 'lucide-react'
import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react'
import { EXAMPLES, analyze, applyFix, fromFragment, type Fix, type Level } from '@interleave/core'
import { ExplainPanel, SharePanel } from './components/Panels.tsx'
import { Register } from './components/Register.tsx'
import { Levels, Repairs, Summary } from './components/Readings.tsx'
import { ProblemList, ScenarioPanel } from './components/ScenarioPanel.tsx'
import { buildPrompt } from './lib/explain.ts'
import { register, scrollToElement } from './lib/view.ts'

const FIRST = EXAMPLES[0]!

function exampleFromUrl(): string | null {
  const id = new URLSearchParams(location.search).get('e')
  return EXAMPLES.some((e) => e.id === id) ? id : null
}

/** Scrolls to a panel and puts the keyboard on its heading. */
function moveTo(panel: 'summary' | 'register') {
  scrollToElement(document.getElementById(panel), 'start')
  document.getElementById(`${panel}-h`)?.focus({ preventScroll: true })
}

export function App() {
  const shared = location.hash.startsWith('#i=')
  const startId = exampleFromUrl() ?? (shared ? null : FIRST.id)
  const [text, setText] = useState(EXAMPLES.find((e) => e.id === startId)?.text ?? '')
  const [exampleId, setExampleId] = useState<string | null>(startId)
  const [level, setLevel] = useState<Level>('rc')
  const [chosen, setChosen] = useState(0)
  const [lit, setLit] = useState<number | null>(null)
  const [tab, setTab] = useState<'share' | 'explain'>('share')
  const [menu, setMenu] = useState(false)
  const [loadError, setLoadError] = useState('')
  const [undo, setUndo] = useState<string | null>(null)
  const menuButton = useRef<HTMLButtonElement>(null)
  const tabsRef = useRef<HTMLElement>(null)
  const editor = useRef<HTMLTextAreaElement>(null)

  const deferred = useDeferredValue(text)
  const report = useMemo(() => analyze(deferred), [deferred])

  useEffect(() => {
    if (!shared) return
    void fromFragment(location.hash).then((v) => {
      if (!v) return setLoadError('This link could not be read. It may have been cut short when it was copied.')
      setText(v.text)
    })
  }, [shared])

  useEffect(() => {
    if (!menu) return
    const close = (e: MouseEvent) => !(e.target as Element).closest('.menu-wrap') && setMenu(false)
    document.addEventListener('click', close)
    return () => document.removeEventListener('click', close)
  }, [menu])

  const inputs = useMemo(() => ({ text: deferred }), [deferred])
  const endings = report.levels?.[level].outcomes
  const ending = endings?.[chosen] ?? endings?.[0]
  const lines = useMemo(() => (report.scenario && ending ? register(report.scenario, level, ending) : []), [report, level, ending])
  const prompt = useMemo(() => (report.scenario && ending ? buildPrompt(report, level, ending, lines) : ''), [report, level, ending, lines])

  const show = (l: Level, n = 0) => {
    setLevel(l)
    setChosen(n)
    setLit(null)
  }

  const edit = (v: string) => {
    setText(v)
    setExampleId(null)
    setUndo(null)
    show(level)
  }

  const openExample = (id: string) => {
    const e = EXAMPLES.find((x) => x.id === id)!
    setText(e.text)
    setExampleId(id)
    setUndo(null)
    show('rc')
    setMenu(false)
    history.replaceState(null, '', `/?e=${id}`)
  }

  const cite = useCallback((n: number) => {
    setLit(n)
    requestAnimationFrame(() => {
      const el = document.getElementById(`line-${n}`)
      el?.focus({ preventScroll: true })
      scrollToElement(el, 'center')
    })
  }, [])

  const goToLine = (line: number) => {
    const el = editor.current
    if (!el) return
    const lines = el.value.split('\n')
    const start = lines.slice(0, line - 1).reduce((n, l) => n + l.length + 1, 0)
    el.focus({ preventScroll: true })
    el.setSelectionRange(start, start + (lines[line - 1]?.length ?? 0))
    el.scrollTop = Math.max(0, (line - 4) * parseFloat(getComputedStyle(el).lineHeight))
    scrollToElement(el, 'center')
  }

  const repair = (f: Fix) => {
    if (f.changed.length) {
      edit(applyFix(text, f))
      setUndo(text)
    }
    show(f.level)
    moveTo(f.changed.length ? 'summary' : 'register')
  }

  const takeBack = () => {
    edit(undo!)
    show('rc')
    moveTo('summary')
  }

  const openTab = (t: 'share' | 'explain') => {
    setTab(t)
    scrollToElement(tabsRef.current, 'start')
    requestAnimationFrame(() => document.getElementById(`tab-${t}`)?.focus({ preventScroll: true }))
  }

  const example = EXAMPLES.find((e) => e.id === exampleId)
  const has = report.summary !== 'empty'

  return (
    <div className="app">
      <header className="topbar">
        <a className="wordmark" href="/" aria-label="Interleave home">
          <svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true">
            <path d="M7 3V8L17 16V21" fill="none" stroke="currentColor" strokeWidth="2.4" />
            <path d="M17 3V8L13.6 10.7M10.4 13.3L7 16V21" fill="none" stroke="currentColor" strokeWidth="2.4" />
          </svg>
          Interleave
        </a>
        <p className="tagline">Every order your transactions can run in</p>
        <nav className="topbar-actions" aria-label="Page actions">
          <div
            className="menu-wrap"
            onKeyDown={(e) => {
              if (e.key !== 'Escape' || !menu) return
              setMenu(false)
              menuButton.current?.focus()
            }}
            onBlur={(e) => !e.currentTarget.contains(e.relatedTarget) && setMenu(false)}
          >
            <button ref={menuButton} type="button" className="btn btn-bar" aria-expanded={menu} aria-haspopup="true" onClick={() => setMenu((m) => !m)}>
              Examples <ChevronDown size={16} aria-hidden="true" />
            </button>
            {menu && (
              <ul className="menu">
                {EXAMPLES.map((e) => (
                  <li key={e.id}>
                    <button type="button" onClick={() => openExample(e.id)} autoFocus={e.id === FIRST.id}>
                      <strong>{e.title}</strong>
                      <span>{e.story}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
          <button type="button" className="btn btn-bar" onClick={() => openTab('share')} disabled={!has}>
            <Link2 size={16} aria-hidden="true" /> Share
          </button>
          <button type="button" className="btn btn-bar" onClick={() => openTab('explain')} disabled={!has}>
            <MessageSquareText size={16} aria-hidden="true" /> Explain
          </button>
        </nav>
      </header>

      <main className="work">
        {loadError && (
          <p className="form-error page-error" role="alert">
            {loadError}
          </p>
        )}
        <div className="col-left">
          <ScenarioPanel ref={editor} value={text} problems={has ? report.problems : []} onChange={edit} onLine={goToLine} />
          {example && (
            <p className="example-story">
              <FileText size={14} aria-hidden="true" /> Made-up example: {example.story}
            </p>
          )}
          {has && (
            <section className="panel tabs" ref={tabsRef} aria-label="Share and explain">
              <div
                className="tablist"
                role="tablist"
                onKeyDown={(e) => {
                  if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return
                  const t = tab === 'share' ? 'explain' : 'share'
                  setTab(t)
                  document.getElementById(`tab-${t}`)?.focus()
                }}
              >
                {(['share', 'explain'] as const).map((t) => (
                  <button key={t} id={`tab-${t}`} type="button" role="tab" aria-selected={tab === t} aria-controls="tab-panel" tabIndex={tab === t ? 0 : -1} className={tab === t ? 'is-on' : ''} onClick={() => setTab(t)}>
                    {t === 'share' ? 'Share' : 'Explain'}
                  </button>
                ))}
              </div>
              <div id="tab-panel" role="tabpanel" aria-labelledby={`tab-${tab}`}>
                {tab === 'share' ? <SharePanel inputs={inputs} /> : <ExplainPanel prompt={prompt} count={lines.length} onLine={cite} />}
              </div>
            </section>
          )}
        </div>
        <div className="col-right">
          {!has ? (
            report.problems.length ? (
              <section className="panel empty-state" aria-labelledby="problems-h">
                <h2 id="problems-h">
                  The scenario has {report.problems.length} {report.problems.length === 1 ? 'problem' : 'problems'}
                </h2>
                <ProblemList problems={report.problems} onLine={goToLine} />
              </section>
            ) : (
              <section className="panel empty-state">
                <h2>Write two transactions</h2>
                <p>Give the tables with a few rows, then each transaction's statements. Interleave runs them in every order they can overlap.</p>
                <p>
                  <button type="button" className="btn btn-ink" onClick={() => openExample(FIRST.id)}>
                    Open the withdrawal example
                  </button>
                </p>
              </section>
            )
          ) : (
            <>
              <Summary report={report} onUndo={undo === null ? null : takeBack} />
              <Levels report={report} level={level} onLevel={show} />
              {ending && <Register scenario={report.scenario!} level={level} endings={endings!} ending={ending} lines={lines} lit={lit} onEnding={(n) => show(level, n)} onLine={cite} />}
              <Repairs report={report} onUse={repair} />
            </>
          )}
        </div>
      </main>
      <footer className="footer">
        <p>Interleave models how Postgres runs these statements, and the model is checked against Postgres 17. Other databases behave differently. Nothing is sent to a database, and your scenario stays in this tab unless you share or explain.</p>
      </footer>
    </div>
  )
}
