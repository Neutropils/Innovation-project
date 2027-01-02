import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { Building2, HardHat, History, Loader2, SearchX, Upload, Users, Wrench } from 'lucide-react'
import api from '@/api'
import { cn } from '@/lib/utils'
import { CARD } from '@/components/PageHero'
import { EmptyState, ErrorState } from '@/components/StateViews'
import { OfflineState, isOfflineError } from '@/components/OfflineMode'
import { useScenario } from '@/prototype/DemoScenarioBar'
import { BTN_OUTLINE, SearchBox } from './adminUi'
import { RECORD_FILTERS, describeEvent, formatWhen, recordLink } from './auditDisplay'

// Owner: Kwan - Admin > Audit: who did what, when, to which record (F07.3).
// Read only. Events are written by the backend services as changes happen; nobody can edit
// or delete them from here. Newest first, 30 at a time with "Show more".

const PAGE_SIZE = 30
const SEARCH_DELAY_MS = 300 // wait for typing to pause before searching

const TYPE_ICONS = { defect: Wrench, lift: Building2, contractor: HardHat, user: Users, import: Upload }

const FIELD =
  'h-11 w-full rounded-xl border border-border bg-card px-3 text-sm text-foreground shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring'

function EventRow({ event }) {
  const { who, role, what, detail } = describeEvent(event)
  const Icon = TYPE_ICONS[event.recordType] ?? History
  const link = recordLink(event)
  return (
    <li className="flex items-start gap-3 px-3 py-3">
      <span className="mt-0.5 flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary dark:text-accent">
        <Icon className="h-4 w-4" aria-hidden="true" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="break-words text-sm text-foreground">
          <span className="font-semibold">{who}</span>
          {role && <span className="text-muted-foreground"> ({role})</span>} {what}
        </p>
        {detail && <p className="mt-0.5 break-words text-sm text-muted-foreground">{detail}</p>}
        <p className="mt-1 flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
          <time dateTime={new Date(event.at).toISOString()}>{formatWhen(event.at)}</time>
          {link && (
            <Link to={link} className="inline-flex min-h-[32px] items-center font-semibold text-primary hover:underline dark:text-accent">
              View
            </Link>
          )}
        </p>
      </div>
    </li>
  )
}

export default function AuditTab() {
  const scenario = useScenario()
  const [recordType, setRecordType] = useState('')
  const [search, setSearch] = useState('') // what is typed
  const [q, setQ] = useState('') // what is searched for, once typing pauses
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  // status: loading | ready | offline | error
  const [state, setState] = useState({ status: 'loading', items: [], total: 0, page: 0 })
  const [more, setMore] = useState({ loading: false, error: '' })
  // Each load gets a number; a reply to an older load (filters changed meanwhile) is ignored,
  // so a slow answer can never overwrite the list for the current filters.
  const latest = useRef(0)

  useEffect(() => {
    const timer = setTimeout(() => setQ(search.trim()), SEARCH_DELAY_MS)
    return () => clearTimeout(timer)
  }, [search])

  const rangeError = from && to && to < from ? 'The end date is before the start date.' : ''

  // Only the filters that are set go in the query string
  const params = useMemo(
    () => Object.fromEntries(Object.entries({ recordType, q, from, to }).filter(([, v]) => v)),
    [recordType, q, from, to]
  )

  const fetchPage = useCallback(
    (page) => api.get('/audit-events', { params: { ...params, page, pageSize: PAGE_SIZE } }).then((res) => res.data.data),
    [params]
  )

  const load = useCallback(async () => {
    if (rangeError) return
    const id = ++latest.current
    setState((s) => ({ ...s, status: 'loading' }))
    setMore({ loading: false, error: '' })
    try {
      const data = await fetchPage(1)
      if (id === latest.current) setState({ status: 'ready', items: data.items, total: data.total, page: 1 })
    } catch (err) {
      if (id === latest.current) setState({ status: isOfflineError(err) ? 'offline' : 'error', items: [], total: 0, page: 0 })
    }
  }, [fetchPage, rangeError])

  useEffect(() => { load() }, [load, scenario])

  async function showMore() {
    const id = latest.current
    setMore({ loading: true, error: '' })
    try {
      const data = await fetchPage(state.page + 1)
      if (id !== latest.current) return
      setState((s) => ({ ...s, items: [...s.items, ...data.items], total: data.total, page: s.page + 1 }))
      setMore({ loading: false, error: '' })
    } catch (err) {
      if (id === latest.current) {
        setMore({ loading: false, error: isOfflineError(err) ? 'You’re offline. Try again when you reconnect.' : 'Couldn’t load more. Try again.' })
      }
    }
  }

  const filtered = Object.keys(params).length > 0
  function clearFilters() {
    setRecordType('')
    setSearch('')
    setQ('')
    setFrom('')
    setTo('')
  }

  return (
    <div className="space-y-4">
      <p className="px-1 text-sm text-muted-foreground">
        Every change to defects, lifts, contractors and user accounts, with who made it and when. The log can’t be edited.
      </p>

      <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_12rem]">
        <SearchBox value={search} onChange={setSearch} label="Search by lift, defect, person or name" />
        <select aria-label="Show" value={recordType} onChange={(e) => setRecordType(e.target.value)} className={FIELD}>
          {RECORD_FILTERS.map((f) => <option key={f.value} value={f.value}>{f.label}</option>)}
        </select>
      </div>
      <div className="grid grid-cols-2 gap-2 sm:max-w-md">
        <label className="text-xs font-medium text-muted-foreground">
          From
          <input type="date" value={from} max={to || undefined} onChange={(e) => setFrom(e.target.value)} className={cn(FIELD, 'mt-1')} />
        </label>
        <label className="text-xs font-medium text-muted-foreground">
          To
          <input type="date" value={to} min={from || undefined} onChange={(e) => setTo(e.target.value)} className={cn(FIELD, 'mt-1')} />
        </label>
      </div>
      {rangeError && <p role="alert" className="text-sm text-destructive">{rangeError}</p>}

      {state.status === 'loading' && (
        <div className={cn(CARD, 'space-y-4 p-4')} aria-hidden="true">
          {[0, 1, 2, 3].map((i) => (
            <span key={i} className="flex gap-3">
              <span className="h-9 w-9 animate-pulse rounded-xl bg-muted" />
              <span className="flex-1 space-y-2">
                <span className="block h-4 w-3/4 animate-pulse rounded bg-muted" />
                <span className="block h-3 w-32 animate-pulse rounded bg-muted" />
              </span>
            </span>
          ))}
        </div>
      )}
      {/* Not kept for offline use: the log is only useful live, and it names people */}
      {state.status === 'offline' && (
        <OfflineState message="The audit log isn’t saved on this device. It loads as soon as you reconnect." onRetry={load} />
      )}
      {state.status === 'error' && (
        <ErrorState title="Couldn’t load the audit log" message="Something went wrong on our side. Try again in a moment." onRetry={load} />
      )}

      {state.status === 'ready' && state.items.length === 0 && (
        filtered ? (
          <EmptyState
            Icon={SearchX}
            title="Nothing matches these filters"
            message="Try another search or a wider date range."
            action={<button type="button" onClick={clearFilters} className={BTN_OUTLINE}>Clear filters</button>}
          />
        ) : (
          <EmptyState Icon={History} title="Nothing recorded yet" message="Changes to defects and the register will appear here as they happen." />
        )
      )}

      {state.status === 'ready' && state.items.length > 0 && (
        <>
          <p className="px-1 text-xs text-muted-foreground" aria-live="polite">
            {state.items.length === state.total ? `${state.total} event${state.total === 1 ? '' : 's'}` : `${state.items.length} of ${state.total} events`}
          </p>
          <ol aria-label="Audit events" className={cn(CARD, 'divide-y divide-border/70 p-2')}>
            {state.items.map((event) => <EventRow key={event.id} event={event} />)}
          </ol>
          {state.items.length < state.total && (
            <div className="flex flex-col items-center gap-2">
              <button type="button" onClick={showMore} disabled={more.loading} className={BTN_OUTLINE}>
                {more.loading && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
                {more.loading ? 'Loading…' : 'Show more'}
              </button>
              {more.error && <p role="alert" className="text-sm text-destructive">{more.error}</p>}
            </div>
          )}
        </>
      )}
    </div>
  )
}
