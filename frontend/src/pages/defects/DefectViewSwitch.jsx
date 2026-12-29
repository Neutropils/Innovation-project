import { Link, useSearchParams } from 'react-router-dom'
import { List, ScanLine } from 'lucide-react'
import { cn } from '@/lib/utils'

// Owner: Si Qi - switches the Defects page between the list and the Lift X-ray.
// The list's filters stay in the URL, so they are still there when you switch back.
// Equal halves, and last in the row on wider screens, so it stays put when you switch.
// `replace` keeps the page's Back button going to where the user came from.
export default function DefectViewSwitch() {
  const [searchParams] = useSearchParams()
  const xray = searchParams.get('view') === 'xray'

  const list = new URLSearchParams(searchParams)
  for (const key of ['view', 'liftId', 'defect']) list.delete(key)
  const scan = new URLSearchParams(searchParams)
  scan.set('view', 'xray')

  const tab = (active) => cn(
    'inline-flex h-[34px] items-center justify-center gap-1.5 whitespace-nowrap rounded-lg px-3 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
    active ? 'bg-primary text-primary-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'
  )
  return (
    <nav aria-label="Defects view" className="inline-grid grid-cols-2 rounded-xl border border-border bg-card p-0.5 shadow-sm sm:order-last">
      <Link replace to={{ search: list.toString() }} aria-current={xray ? undefined : 'page'} className={tab(!xray)}>
        <List className="h-4 w-4" aria-hidden="true" />
        List
      </Link>
      <Link replace to={{ search: scan.toString() }} aria-current={xray ? 'page' : undefined} className={tab(xray)}>
        <ScanLine className="h-4 w-4" aria-hidden="true" />
        Lift X-ray
      </Link>
    </nav>
  )
}
