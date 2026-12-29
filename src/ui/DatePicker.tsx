import { CalendarDays, ChevronDown, ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { addDays, addMonths, firstWeekday, formatDate, formatDay, formatMonth, formatShortMonth, formatYears, isNever, monthGrid, NEVER, relative, startYear, today, zoomCells, zoomKey, type Zoom } from '../lib/dates.ts'
import { Sheet } from './base.tsx'

type Kind = 'expiry' | 'plan' | 'past'
type Shortcut = [string, string]
function shortcuts(kind: Kind): Shortcut[] {
  const t = today()
  if (kind === 'past') return [['Today', t], ['Yesterday', addDays(t, -1)], ['2 days ago', addDays(t, -2)], ['Last week', addDays(t, -7)]]
  if (kind === 'plan') return [['Today', t], ['Tomorrow', addDays(t, 1)], ['In 3 days', addDays(t, 3)], ['In 1 week', addDays(t, 7)], ['In 2 weeks', addDays(t, 14)], ['In 1 month', addMonths(t, 1)]]
  return [['3 days', addDays(t, 3)], ['1 week', addDays(t, 7)], ['2 weeks', addDays(t, 14)], ['1 month', addMonths(t, 1)], ['3 months', addMonths(t, 3)],
    ['6 months', addMonths(t, 6)], ['1 year', addMonths(t, 12)], ['2 years', addMonths(t, 24)], ['Never expires', NEVER]]
}

/** What the arrows move by in each view, in months, and where tapping the header leads. */
const views = {
  days: { unit: 'month', move: 1, out: 'months', choose: 'month' },
  months: { unit: 'year', move: 12, out: 'years', choose: 'year' },
  years: { unit: 'decade', move: 120, out: 'decades', choose: 'decade' },
  decades: { unit: 'century', move: 1200, out: null, choose: null },
} as const

/** Large button that shows the chosen date and opens the full-screen calendar. */
export function DateField({ value, onChange, label, kind = 'plan', clearable }: { value: string | null; onChange: (v: string | null) => void; label: string; kind?: Kind; clearable?: boolean }) {
  const [open, setOpen] = useState(false)
  return <>
    <button type="button" className="date-field" onClick={() => setOpen(true)} aria-label={`${label}: ${value ? formatDate(value) : 'not set'}. Change`}>
      <CalendarDays />
      <span><b>{value ? (isNever(value) ? 'Never expires' : formatDate(value)) : 'Choose a date'}</b>{value && !isNever(value) && <small>{relative(value)}</small>}</span>
    </button>
    {open && <DateDialog value={value} label={label} kind={kind} clearable={clearable} onClose={() => setOpen(false)} onPick={(v) => { onChange(v); setOpen(false) }} />}
  </>
}

function DateDialog({ value, label, kind, clearable, onPick, onClose }: { value: string | null; label: string; kind: Kind; clearable?: boolean; onPick: (v: string | null) => void; onClose: () => void }) {
  const t = today()
  const [month, setMonth] = useState(value && !isNever(value) ? value : t)
  const [view, setView] = useState<'days' | Zoom>('days')
  const head = useRef<HTMLElement>(null)
  const zoomed = useRef(false)
  // The pressed button goes away with its view, so focus moves to the header. Not on first open.
  useEffect(() => { if (zoomed.current) head.current?.focus() }, [view])
  const zoom = (to: 'days' | Zoom, at = month) => { zoomed.current = true; setMonth(at); setView(to) }
  const start = firstWeekday()
  const days = monthGrid(month, start)
  const { unit, move, out, choose } = views[view]
  const title = view === 'days' ? formatMonth(month) : view === 'months' ? month.slice(0, 4) : formatYears(month, view === 'years' ? 10 : 100)
  const chosen = value && !isNever(value) ? value : null
  return <Sheet title={label} onClose={onClose} size="full">
    <div className="picker">
      <div className="quick-dates">
        {shortcuts(kind).map(([name, d]) => <button type="button" key={name} aria-pressed={d === value} onClick={() => onPick(d)}>{name}</button>)}
        {clearable && <button type="button" onClick={() => onPick(null)}>No date</button>}
      </div>
      <div className="cal-head">
        {view === 'days' && <button type="button" className="icon-btn cal-year" aria-label="Previous year" onClick={() => setMonth(addMonths(month, -12))}><ChevronsLeft /></button>}
        <button type="button" className="icon-btn" aria-label={`Previous ${unit}`} onClick={() => setMonth(addMonths(month, -move))}><ChevronLeft /></button>
        <span className="cal-title" aria-live="polite">
          {out ? <button type="button" ref={(el) => { head.current = el }} aria-label={`${title}. Choose a ${choose}`} onClick={() => zoom(out)}>{title}<ChevronDown size={18} /></button>
            : <strong ref={(el) => { head.current = el }} tabIndex={-1}>{title}</strong>}
        </span>
        <button type="button" className="icon-btn" aria-label={`Next ${unit}`} onClick={() => setMonth(addMonths(month, move))}><ChevronRight /></button>
        {view === 'days' && <button type="button" className="icon-btn cal-year" aria-label="Next year" onClick={() => setMonth(addMonths(month, 12))}><ChevronsRight /></button>}
      </div>
      {view === 'days' ? <div className="cal" key={view}>
        {days.slice(0, 7).map((d) => <span key={d} className="dow">{formatDay(d).match(/\p{L}+/u)?.[0].slice(0, 3)}</span>)}
        {days.map((d) => <button type="button" key={d} aria-label={formatDate(d)} aria-pressed={d === value} aria-current={d === t ? 'date' : undefined}
          className={d.slice(0, 7) !== month.slice(0, 7) ? 'other' : ''} onClick={() => onPick(d)}>{Number(d.slice(8))}</button>)}
      </div> : <div className="cal zoom" key={view}>
        {zoomCells(month, view).map((d) => <button type="button" key={d} aria-label={view === 'decades' ? formatYears(d, 10) : undefined}
          aria-pressed={!!chosen && zoomKey(d, view) === zoomKey(chosen, view)} aria-current={zoomKey(d, view) === zoomKey(t, view) ? 'date' : undefined}
          onClick={() => zoom(view === 'months' ? 'days' : view === 'years' ? 'months' : 'years', d)}>
          {view === 'months' ? formatShortMonth(d) : view === 'years' ? d.slice(0, 4) : `${startYear(d, 10)}s`}
        </button>)}
      </div>}
    </div>
  </Sheet>
}
