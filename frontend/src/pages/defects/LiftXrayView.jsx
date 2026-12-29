import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { ArrowLeft, Check, ChevronDown, ChevronRight, SearchX, ShieldCheck, Wrench } from 'lucide-react'
import api from '@/api'
import { cn } from '@/lib/utils'
import PageHero, { CARD, PageShell } from '@/components/PageHero'
import { EmptyState, ErrorState } from '@/components/StateViews'
import { OfflineBanner, OfflineState, useOfflineLoad } from '@/components/OfflineMode'
import DemoScenarioBar, { useScenario } from '@/prototype/DemoScenarioBar'
import DefectViewSwitch from './DefectViewSwitch'
import LiftFinder from './LiftFinder'
import LiftXray from './LiftXray'
import { SEVERITY_META, formatShortDate } from './defectDisplay'
import { PARTS, companiesFrom, dateAt, dueIn, historyOf, liftsFrom, matchesLiftSearch, plural } from './liftMap'

// Owner: Si Qi
// Features: F02.8 (find defects by lift and part), F02.9 overdue, F02.10 what happened over time.
// The "Lift X-ray" view of the Defects page: /defects?view=xray&liftId=1&defect=88
// ?q= and ?contractorId= are shared with the list, so a search carries over between the two.
// Choose a lift -> numbered pins show what is broken -> open a row to read what happened to it.
// Uses GET /api/defects - no extra endpoint.

const FIRST_FIXED = 3   // fixed parts shown before "Show all"
const NUMBER = { critical: 'bg-destructive text-destructive-foreground', major: 'bg-accent text-accent-foreground', minor: 'bg-muted-foreground text-background' }

// "7 Oct", or "7 Oct 2025" when it wasn't this year
function shortDay(offset) {
  const iso = dateAt(offset)
  return iso.slice(0, 4) === dateAt(0).slice(0, 4) ? formatShortDate(iso) : `${formatShortDate(iso)} ${iso.slice(0, 4)}`
}

// The finding, in one line: something that keeps failing matters most, then overdue, then open.
function headline(open) {
  const repeat = open.filter((f) => f.nth > 1).sort((a, b) => b.nth - a.nth)[0]
  if (repeat) return `${repeat.part}: broken again after ${plural(repeat.nth - 1, 'repair')}`
  const overdue = open.filter((f) => f.due < 0).length
  if (overdue) return `${plural(overdue, 'overdue defect')} on this lift`
  if (open.length) return `${plural(open.length, 'open defect')}, none overdue`
  return 'No open defects on this lift'
}

// What happened to one part, oldest first: failed, fixed, failed again ... and when it is due
function PartHistory({ fault, faults }) {
  const steps = historyOf(fault, faults).flatMap((f, i) => [
    { key: `${f.id}-failed`, day: f.from, title: i === 0 ? 'Failed inspection' : 'Failed again', note: f.item || f.description },
    ...(f.to === null ? [] : [{ key: `${f.id}-fixed`, day: f.to, title: 'Fixed', fixed: true }]),
  ])
  return (
    <ol aria-label={`What happened to: ${fault.part}`} className="relative space-y-2.5 before:absolute before:bottom-2 before:left-[9px] before:top-2 before:w-px before:bg-border">
      {steps.map((s) => (
        <li key={s.key} className="relative flex gap-3 text-sm">
          <span className={cn('mt-0.5 flex h-[19px] w-[19px] flex-shrink-0 items-center justify-center rounded-full ring-4 ring-card', s.fixed ? 'bg-primary text-primary-foreground' : 'bg-destructive text-destructive-foreground')}>
            {s.fixed ? <Check className="h-3 w-3" strokeWidth={3} aria-hidden="true" /> : <span className="text-xs font-bold leading-none" aria-hidden="true">!</span>}
          </span>
          <span className="min-w-14 flex-shrink-0 tabular-nums text-muted-foreground">{shortDay(s.day)}</span>
          <span className="min-w-0">
            <span className="font-medium text-foreground">{s.title}</span>
            {s.note && <span className="block text-xs text-muted-foreground">{s.note}</span>}
          </span>
        </li>
      ))}
    </ol>
  )
}

function OpenDefect({ fault, number, faults, expanded, onToggle }) {
  const severity = SEVERITY_META[fault.severity]
  const late = fault.due < 0
  const panelId = `fault-${fault.id}`
  return (
    <li>
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={expanded}
        aria-controls={panelId}
        className="flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left transition-colors hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
      >
        <span className={cn('flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-full text-sm font-bold', NUMBER[fault.severity])}>{number}</span>
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-semibold text-foreground">{fault.part}</span>
          <span className="block text-xs text-muted-foreground">
            {severity.label} · <span className={cn(late && 'font-semibold text-destructive')}>{dueIn(fault)}</span>
            {fault.nth > 1 && <> · failed {fault.nth} times</>}
          </span>
        </span>
        <ChevronDown className={cn('h-4 w-4 flex-shrink-0 text-muted-foreground transition-transform', expanded && 'rotate-180')} aria-hidden="true" />
      </button>
      {expanded && (
        <div id={panelId} className="space-y-3 pb-4 pl-[52px] pr-3">
          <PartHistory fault={fault} faults={faults} />
          {!PARTS[fault.code_] && <p className="text-xs text-muted-foreground">This checklist item isn’t on the drawing.</p>}
          <Link
            to={`/defects/${fault.id}`}
            className="inline-flex h-9 items-center gap-1 rounded-xl border border-border bg-card px-3 text-sm font-semibold text-foreground shadow-sm transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            Open {fault.code}
            <ChevronRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </div>
      )}
    </li>
  )
}

// One lift. Mounted fresh for each lift (key), so the open row starts clean.
function LiftStory({ lift, initialDefectId, scrollHere }) {
  const top = useRef(null)
  // Only when it appears: skip past the search to the lift the user just tapped
  useEffect(() => {
    if (scrollHere) top.current?.scrollIntoView?.({ block: 'start' })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const open = useMemo(() => lift.faults.filter((f) => f.to === null).sort((a, b) => b.nth - a.nth || a.due - b.due), [lift])
  // Fixed and not part of an open row's history, newest fix first
  const fixed = lift.faults
    .filter((f) => f.to !== null && !open.some((o) => o.code_ && o.code_ === f.code_))
    .sort((a, b) => b.to - a.to)
  const [allFixed, setAllFixed] = useState(false)
  const [selectedId, setSelectedId] = useState((open.find((f) => f.id === initialDefectId) ?? open[0])?.id ?? null)

  // One pin per part, numbered like the list. The open row's pin shows the part's name.
  const pins = [...new Map(open.map((f, i) => [f.code_ ?? f.id, { fault: f, label: i + 1, named: f.id === selectedId }]).reverse()).values()]
  const focus = open.find((f) => f.id === selectedId)?.zone

  return (
    <section
      ref={top}
      aria-label={lift.liftName}
      className={cn(CARD, 'scroll-mt-20 overflow-hidden md:scroll-mt-4')}
    >
      <header className="border-b border-border/70 px-4 py-3 md:px-5">
        <p className="text-xs text-muted-foreground"><span className="font-mono font-medium text-foreground/80">{lift.liftCode}</span> · {lift.liftName} · {lift.company}</p>
        <h2 className="mt-0.5 text-lg font-semibold leading-snug text-foreground">{headline(open)}</h2>
      </header>

      <div className="md:grid md:grid-cols-[320px_minmax(0,1fr)] lg:grid-cols-[372px_minmax(0,1fr)]">
        <div className="border-b border-border/70 bg-muted/40 p-4 md:border-b-0 md:border-r">
          <div className="md:sticky md:top-4">
            <LiftXray
              pins={pins}
              focus={focus}
              onSelect={(f) => setSelectedId(f.id)}
              label={`Drawing of ${lift.liftCode}. ${open.length ? `Broken: ${open.map((f) => f.part).join(', ')}.` : 'Nothing is broken.'}`}
            />
          </div>
        </div>

        <div className="p-2">
          <h3 className="px-3 pb-1 pt-2 text-sm font-semibold text-foreground">Broken now</h3>
          {open.length === 0 ? (
            <p className="px-3 py-2 text-sm text-muted-foreground">Nothing. Every defect on this lift has been fixed.</p>
          ) : (
            <ul className="divide-y divide-border/70">
              {open.map((f, i) => (
                <OpenDefect
                  key={f.id}
                  fault={f}
                  number={i + 1}
                  faults={lift.faults}
                  expanded={f.id === selectedId}
                  onToggle={() => setSelectedId(f.id === selectedId ? null : f.id)}
                />
              ))}
            </ul>
          )}
          {fixed.length > 0 && (
            <>
              <h3 className="mt-2 border-t border-border/70 px-3 pb-1 pt-4 text-sm font-semibold text-foreground">Fixed before</h3>
              <ul>
                {(allFixed ? fixed : fixed.slice(0, FIRST_FIXED)).map((f) => (
                  <li key={f.id}>
                    <Link to={`/defects/${f.id}`} className="flex items-center gap-3 rounded-xl px-3 py-2.5 transition-colors hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring">
                      <span className="flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary dark:text-accent"><Check className="h-4 w-4" aria-hidden="true" /></span>
                      <span className="min-w-0 flex-1">
                        <span className="block text-sm font-medium text-foreground">{f.part}</span>
                        <span className="block text-xs text-muted-foreground">{f.item || f.description} · fixed {shortDay(f.to)}</span>
                      </span>
                      <ChevronRight className="h-4 w-4 flex-shrink-0 text-muted-foreground" aria-hidden="true" />
                    </Link>
                  </li>
                ))}
              </ul>
              {fixed.length > FIRST_FIXED && (
                <button
                  type="button"
                  onClick={() => setAllFixed((a) => !a)}
                  aria-expanded={allFixed}
                  className="mx-3 mb-2 mt-1 rounded-lg text-sm font-semibold text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring dark:text-accent"
                >
                  {allFixed ? 'Show fewer' : `Show all ${fixed.length} fixed`}
                </button>
              )}
            </>
          )}
        </div>
      </div>
    </section>
  )
}

export default function LiftXrayView() {
  const scenario = useScenario()
  const navigate = useNavigate()
  const location = useLocation()
  const [searchParams, setSearchParams] = useSearchParams()
  const tappedOnPhone = useRef(false)
  const fetchAll = useCallback(() => api.get('/defects').then((res) => res.data.data), [])
  const [state, load] = useOfflineLoad('defects:xray', fetchAll)
  useEffect(() => { load() }, [load, scenario])

  const q = searchParams.get('q') ?? ''
  const contractorId = searchParams.get('contractorId') ?? ''
  const allLifts = useMemo(() => liftsFrom(state.data ?? []), [state.data])
  const companies = useMemo(() => companiesFrom(state.data ?? []), [state.data])
  const lifts = useMemo(
    () => allLifts.filter((l) => l.defects.some((d) => matchesLiftSearch(d, q) && (!contractorId || String(d.contractorId) === contractorId))),
    [allLifts, q, contractorId]
  )
  // The lift in the URL while it matches; otherwise the match that needs a look first
  const lift = lifts.find((l) => String(l.id) === searchParams.get('liftId')) ?? lifts[0]

  function setParams(changes) {
    const next = new URLSearchParams(searchParams)
    for (const [key, value] of Object.entries(changes)) {
      if (value) next.set(key, value)
      else next.delete(key)
    }
    setSearchParams(next, { replace: true })
  }

  return (
    <PageShell>
      <button
        type="button"
        onClick={() => (location.key !== 'default' ? navigate(-1) : navigate('/overview'))}
        className="-mb-2 -ml-2 inline-flex h-10 items-center gap-1.5 rounded-xl px-2 text-sm font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        Back
      </button>
      <PageHero Icon={Wrench} eyebrow="All lift companies" title="Defects" actions={<DefectViewSwitch />}>
        <p>Choose a lift to see what’s broken and where</p>
      </PageHero>

      {state.savedAt && <OfflineBanner savedAt={state.savedAt} what="defects" onRetry={load} retrying={state.retrying} />}
      {state.status === 'loading' && (
        <div className="space-y-5" aria-hidden="true">
          <div className={cn(CARD, 'h-40 animate-pulse')} />
          <div className={cn(CARD, 'h-96 animate-pulse')} />
        </div>
      )}
      {state.status === 'offline' && <OfflineState onRetry={load} retrying={state.retrying} />}
      {state.status === 'error' && (
        <ErrorState title="Couldn’t load the lift" message="Something went wrong on our side. Try again in a moment." onRetry={load} />
      )}
      {state.status === 'ready' && allLifts.length === 0 && (
        <EmptyState Icon={ShieldCheck} title="No defects yet" message="When an inspection fails an item, it lights up here in the part of the lift it belongs to." />
      )}
      {state.status === 'ready' && allLifts.length > 0 && (
        <>
          <LiftFinder
            lifts={lifts}
            companies={companies}
            q={q}
            contractorId={contractorId}
            selectedId={lift?.id}
            onSearch={(value) => setParams({ q: value })}
            onCompany={(value) => setParams({ contractorId: value })}
            onChoose={(id) => {
              tappedOnPhone.current = window.innerWidth < 768   // the lift is below the cards there
              setParams({ liftId: String(id), defect: '' })
            }}
          />
          {lift
            ? <LiftStory key={`${lift.id}:${searchParams.get('defect') ?? ''}`} lift={lift} initialDefectId={Number(searchParams.get('defect'))} scrollHere={searchParams.has('defect') || tappedOnPhone.current} />
            : (
              <EmptyState
                Icon={SearchX}
                title="No lifts match"
                message="Try a lift code, block, company or part, or clear the search."
                action={
                  <button type="button" onClick={() => setParams({ q: '', contractorId: '' })} className="inline-flex h-10 items-center rounded-xl bg-primary px-4 text-sm font-semibold text-primary-foreground hover:bg-primary/90">
                    Show all lifts
                  </button>
                }
              />
            )}
        </>
      )}
      <DemoScenarioBar className="bg-card/70 backdrop-blur" />
    </PageShell>
  )
}
