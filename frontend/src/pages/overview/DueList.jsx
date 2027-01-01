import { useCallback, useEffect } from 'react'
import { Link } from 'react-router-dom'
import { ChevronRight } from 'lucide-react'
import api from '@/api'
import { cn } from '@/lib/utils'
import { useOfflineLoad } from '@/components/OfflineMode'
import { CARD } from '@/components/PageHero'
import { dateAt, dueIn, toFaults } from '@/pages/defects/liftMap'

// Owner: Si Qi
// Features: F02.9 overdue, F08.1 open and F08.2 overdue - which repairs to chase first.
// Open defects in three plain lists: overdue, due in the next 7 days, due later. Tapping one
// opens that lift's X-ray. Uses GET /api/defects?status=active - no extra endpoint.
// Extra to the page: if it can't load, the counts and company list still stand on their own.

const MAX_ROWS = 4   // per list, most urgent first; "See all" opens the rest on the Defects page
const WEEK = 7

// Every open defect is in exactly one group, and `to` opens the same set on the Defects page
export function groupByDue(faults) {
  const sorted = [...faults].sort((a, b) => a.due - b.due)
  return [
    { key: 'overdue', title: 'Overdue', empty: 'Nothing is overdue.', to: '/defects?overdue=true', list: sorted.filter((f) => f.due < 0) },
    { key: 'week', title: 'Due in the next 7 days', empty: 'Nothing due this week.', to: `/defects?status=active&dueFrom=${dateAt(0)}&dueTo=${dateAt(WEEK)}`, list: sorted.filter((f) => f.due >= 0 && f.due <= WEEK) },
    { key: 'later', title: 'Due later', empty: 'Nothing due later.', to: `/defects?status=active&dueFrom=${dateAt(WEEK + 1)}`, list: sorted.filter((f) => f.due > WEEK) },
  ]
}

function Row({ fault }) {
  return (
    <li>
      <Link
        to={`/defects?view=xray&liftId=${fault.liftId}&defect=${fault.id}`}
        className="flex items-center gap-2 rounded-xl px-3 py-2.5 transition-colors hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <span className="min-w-0 flex-1">
          <span className="block break-words text-sm font-semibold leading-snug text-foreground">{fault.part}</span>
          <span className="block text-xs text-muted-foreground"><span className="font-mono text-foreground/80">{fault.liftCode}</span> · {fault.liftName} · {fault.contractorName}</span>
          <span className={cn('block text-xs first-letter:uppercase', fault.due < 0 ? 'font-semibold text-destructive' : 'text-muted-foreground')}>{dueIn(fault)}</span>
        </span>
        <ChevronRight className="h-4 w-4 flex-shrink-0 text-muted-foreground" aria-hidden="true" />
      </Link>
    </li>
  )
}

export default function DueList() {
  const fetchActive = useCallback(
    () => api.get('/defects', { params: { status: 'active' } }).then((res) => res.data.data),
    []
  )
  const [state, load] = useOfflineLoad('defects:deadlines', fetchActive)
  useEffect(() => { load() }, [load])

  if (state.status === 'loading') return <div className={cn(CARD, 'h-72 animate-pulse')} aria-hidden="true" />
  if (!Array.isArray(state.data) || state.data.length === 0) return null

  return (
    <section aria-labelledby="fix-first" className={cn(CARD, 'p-2')}>
      <div className="border-b border-border/70 px-3 pb-2.5 pt-2">
        <h2 id="fix-first" className="text-base font-semibold text-foreground">Fix first</h2>
      </div>

      <div className="grid divide-y divide-border/70 lg:grid-cols-3 lg:divide-x lg:divide-y-0">
        {groupByDue(toFaults(state.data)).map((g) => (
          <div key={g.key} className="flex min-w-0 flex-col py-2 lg:px-1">
            <h3 id={`due-${g.key}`} className={cn('px-3 py-1.5 text-sm font-semibold', g.key === 'overdue' && g.list.length > 0 ? 'text-destructive' : 'text-foreground')}>
              {g.title} ({g.list.length})
            </h3>
            {g.list.length === 0 ? (
              <p className="px-3 py-2 text-sm text-muted-foreground">{g.empty}</p>
            ) : (
              <ul aria-labelledby={`due-${g.key}`}>
                {g.list.slice(0, MAX_ROWS).map((f) => <Row key={f.id} fault={f} />)}
              </ul>
            )}
            {g.list.length > MAX_ROWS && (
              <Link
                to={g.to}
                className="mx-3 mb-1 mt-auto self-start rounded-lg pt-1.5 text-sm font-semibold text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring dark:text-accent"
              >
                See all {g.list.length}<span className="sr-only"> {g.title.toLowerCase()}</span>
              </Link>
            )}
          </div>
        ))}
      </div>
    </section>
  )
}
