import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { AlertTriangle, CheckCircle2, Info, X } from 'lucide-react'
import { cn } from '@/lib/utils'

// Owner: Kwan - F06.4 Action feedback: the short message that pops up after a save,
// upload, export or submit. Shared by every page.
//
// How to use it from any page:
//   import { toast } from '@/components/Toast'
//   toast.success('LIFT-0427 updated.')
//   toast.error('Export failed', { description: 'Try again in a moment.' })
//
// <Toaster /> is mounted once in layouts/AppLayout.jsx and draws the messages.
//
// Why a small store and not a React context: `toast` is a plain object, so it works without
// wrapping the app in a provider, and a page rendered on its own (e.g. in another teammate's
// test) simply shows nothing instead of crashing.
//
// Use a toast for the result of an action. Keep messages that must stay on screen inline
// instead: form errors next to the field, and anything the user has to copy (a temporary
// password) in a Notice.

const DURATION = { success: 5000, info: 5000, error: 8000 } // errors stay longer: there's more to read
const MAX_VISIBLE = 3 // older messages drop off so the stack never covers the page

// ── The store ────────────────────────────────────────────────────────────────
// A list of messages plus the components listening to it (publish/subscribe).
// React reads it through useSyncExternalStore in <Toaster />.

let toasts = []
let nextId = 1
const listeners = new Set()

function emit() {
  listeners.forEach((listener) => listener())
}

function subscribe(listener) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

const getSnapshot = () => toasts

function show(type, title, { description, duration } = {}) {
  const id = nextId++
  // The same message twice (e.g. a double-tapped button) replaces the first instead of stacking
  const others = toasts.filter((t) => !(t.type === type && t.title === title))
  toasts = [...others, { id, type, title, description, duration: duration ?? DURATION[type] }].slice(-MAX_VISIBLE)
  emit()
  return id
}

export function dismissToast(id) {
  toasts = toasts.filter((t) => t.id !== id)
  emit()
}

export function clearToasts() {
  toasts = []
  emit()
}

export const toast = {
  success: (title, options) => show('success', title, options),
  error: (title, options) => show('error', title, options),
  info: (title, options) => show('info', title, options),
  dismiss: dismissToast,
}

// ── Drawing ──────────────────────────────────────────────────────────────────

const STYLES = {
  success: { Icon: CheckCircle2, border: 'border-primary/30', icon: 'text-primary dark:text-accent' },
  info: { Icon: Info, border: 'border-border', icon: 'text-muted-foreground' },
  error: { Icon: AlertTriangle, border: 'border-destructive/40', icon: 'text-destructive' },
}

function ToastItem({ item }) {
  const { Icon, border, icon } = STYLES[item.type]
  // The timer pauses while the pointer or keyboard focus is on the message, so it can't
  // vanish while someone is reading it (WCAG 2.2.1 Timing Adjustable).
  const [paused, setPaused] = useState(false)
  const remaining = useRef(item.duration)

  useEffect(() => {
    if (paused) return undefined
    const startedAt = Date.now()
    const timer = setTimeout(() => dismissToast(item.id), remaining.current)
    return () => {
      clearTimeout(timer)
      remaining.current -= Date.now() - startedAt // resume from where it stopped, not from the start
    }
  }, [paused, item.id])

  return (
    <div
      // An error interrupts the screen reader straight away; a success waits its turn
      role={item.type === 'error' ? 'alert' : 'status'}
      aria-atomic="true"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
      className={cn(
        'pointer-events-auto flex w-full max-w-sm items-start gap-3 rounded-2xl border bg-card px-4 py-3 shadow-lg',
        'animate-in fade-in slide-in-from-bottom-2 duration-200 motion-reduce:animate-none',
        border
      )}
    >
      <Icon className={cn('mt-0.5 h-5 w-5 flex-shrink-0', icon)} aria-hidden="true" />
      <div className="min-w-0 flex-1 text-sm">
        <p className="break-words font-semibold text-foreground">{item.title}</p>
        {item.description && <p className="mt-0.5 break-words text-muted-foreground">{item.description}</p>}
      </div>
      <button
        type="button"
        onClick={() => dismissToast(item.id)}
        aria-label="Dismiss notification"
        // 40px tap target, pulled into the corner so the card stays compact (F06.2)
        className="-my-1.5 -mr-2 flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <X className="h-4 w-4" aria-hidden="true" />
      </button>
    </div>
  )
}

// Mount once. On phones the stack sits just above the bottom nav; from md up, bottom right.
export function Toaster() {
  const items = useSyncExternalStore(subscribe, getSnapshot, getSnapshot)

  // Leftover messages are dropped when the app shell goes away (signing out, or between tests)
  useEffect(() => clearToasts, [])

  return (
    <section
      aria-label="Notifications"
      className="pointer-events-none fixed inset-x-0 bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-50 flex flex-col items-center gap-2 px-4 md:inset-x-auto md:bottom-6 md:right-6 md:items-end md:px-0"
    >
      {items.map((item) => (
        <ToastItem key={item.id} item={item} />
      ))}
    </section>
  )
}
