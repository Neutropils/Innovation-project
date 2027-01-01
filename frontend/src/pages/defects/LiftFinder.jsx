import { useState } from 'react'
import { Search, X } from 'lucide-react'
import { cn } from '@/lib/utils'
import { CARD } from '@/components/PageHero'

// Owner: Si Qi - finds a lift on the Lift X-ray: search, company and lift cards.
// Same search box and rule as the Defects list, so "apex door" works in both.

const FIRST_LIFTS = 4   // cards shown before "Show all"; the most urgent lifts come first

function LiftCard({ lift, selected, onChoose }) {
  return (
    <li className="min-w-0">
      <button
        type="button"
        aria-pressed={selected}
        onClick={() => onChoose(lift.id)}
        className={cn(
          'flex h-full w-full flex-col rounded-xl border px-3 py-2.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
          selected ? 'border-primary/40 bg-primary/10' : 'border-border bg-card hover:bg-muted/60'
        )}
      >
        <span className="block truncate text-sm font-semibold text-foreground">{lift.liftName}</span>
        {/* Two lifts in one block can share a name, so the code tells them apart */}
        <span className="mt-0.5 block truncate font-mono text-xs text-foreground/80">{lift.liftCode}</span>
        <span className="mt-0.5 block truncate text-xs text-muted-foreground">{lift.company}</span>
        <span className="mt-1 block text-xs text-muted-foreground">
          {lift.open} open
          {lift.overdue > 0 && <span className="font-semibold text-destructive"> · {lift.overdue} overdue</span>}
        </span>
        {lift.repeat > 1 && <span className="block text-xs font-semibold text-accent">Same part failed {lift.repeat} times</span>}
      </button>
    </li>
  )
}

//   lifts       lifts that match the search and company, most urgent first
//   companies   [{ id, name, count }] - count = lifts with defects
export default function LiftFinder({ lifts, companies, q, contractorId, selectedId, onSearch, onCompany, onChoose }) {
  const [all, setAll] = useState(false)
  // Keep the chosen lift on screen, in the last place, when it isn't one of the first few
  const first = lifts.slice(0, FIRST_LIFTS)
  const chosen = lifts.find((l) => l.id === selectedId)
  const shown = all || !chosen || first.includes(chosen) ? (all ? lifts : first) : [...first.slice(0, -1), chosen]

  return (
    <section aria-label="Find a lift" className={cn(CARD, 'space-y-3 p-3')}>
      <div className="px-1">
        <h2 className="text-base font-semibold text-foreground">Choose a lift</h2>
        <p className="text-xs text-muted-foreground">Lifts where the same part keeps failing come first</p>
      </div>
      <div className="flex flex-col gap-2 sm:flex-row">
        <div className="relative min-w-0 flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
          <input
            type="search"
            value={q}
            onChange={(e) => onSearch(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Escape') onSearch('') }}
            aria-label="Search lifts"
            placeholder="Search lift, block, company or part"
            className="h-11 w-full rounded-xl border border-border bg-card pl-9 pr-10 text-sm text-foreground shadow-sm placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-search-cancel-button]:hidden"
          />
          {q && (
            <button
              type="button"
              onClick={() => onSearch('')}
              aria-label="Clear search"
              className="absolute right-1.5 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          )}
        </div>
        <select
          aria-label="Lift company"
          value={contractorId}
          onChange={(e) => onCompany(e.target.value)}
          className="h-11 rounded-xl border border-border bg-card px-3 text-sm text-foreground shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:w-56"
        >
          <option value="">All companies</option>
          {companies.map((c) => <option key={c.id} value={String(c.id)}>{c.name} ({c.count})</option>)}
        </select>
      </div>

      {lifts.length > 0 && (
        <ul aria-label="Lifts" className="grid grid-cols-2 gap-2 lg:grid-cols-4">
          {shown.map((l) => <LiftCard key={l.id} lift={l} selected={l.id === selectedId} onChoose={onChoose} />)}
        </ul>
      )}
      {lifts.length > FIRST_LIFTS && (
        <button
          type="button"
          onClick={() => setAll((a) => !a)}
          aria-expanded={all}
          className="block rounded-lg px-1 text-sm font-semibold text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring dark:text-accent"
        >
          {all ? 'Show fewer' : `Show all ${lifts.length} lifts`}
        </button>
      )}
    </section>
  )
}
