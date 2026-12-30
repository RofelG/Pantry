import { Info as InfoIcon, Minus, Plus, Undo2, X } from 'lucide-react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { Link } from 'react-router'
import { help, type Topic } from '../lib/help.ts'
import { pictureUrl } from '../lib/api.ts'
import { relative, formatDate, daysUntil, isNever } from '../lib/dates.ts'
import type { Tone } from '../lib/urgency.ts'
import { dismissToast, useToast } from './toast.ts'

/** Modal on the browser's top layer: focus trap, Escape and Android "back" come built in. */
export function Sheet({ title, onClose, children, footer, info, size = 'auto' }: {
  title: ReactNode; onClose: () => void; children: ReactNode; footer?: ReactNode; info?: Topic; size?: 'auto' | 'tall' | 'full'
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const d = ref.current!
    d.showModal()
    return () => d.close()
  }, [])
  return createPortal(
    <dialog ref={ref} className={`sheet sheet-${size}`} onCancel={(e) => { e.preventDefault(); e.stopPropagation(); onClose() }}
      onClick={(e) => { if (e.target === ref.current && size === 'auto') onClose() }}>
      <div className="sheet-in">
        <header className="sheet-head">
          <h2>{title}</h2>
          {info && <Info topic={info} />}
          <button className="icon-btn" onClick={onClose} aria-label="Close"><X /></button>
        </header>
        <div className="sheet-body">{children}</div>
        {footer && <footer className="sheet-foot">{footer}</footer>}
        <ToastSlot />
      </div>
    </dialog>, document.body)
}

/** The "i" button. Opens a short explanation of the thing beside it. */
export function Info({ topic }: { topic: Topic }) {
  const [open, setOpen] = useState(false)
  const h = help[topic]
  return <>
    <button type="button" className="info-btn" aria-label={`Help: ${h.title}`} onClick={(e) => { e.preventDefault(); e.stopPropagation(); setOpen(true) }}><InfoIcon size={18} /></button>
    {open && <Sheet title={h.title} onClose={() => setOpen(false)} footer={<button className="btn primary" onClick={() => setOpen(false)}>Got it</button>}>
      <HelpBody topic={topic} />
    </Sheet>}
  </>
}
export const HelpBody = ({ topic }: { topic: Topic }) => <div className="help">{help[topic].body.map((p) => <p key={p}>{p}</p>)}</div>

/** Toasts must also render inside open dialogs, because the top layer covers the page. */
export function ToastSlot() {
  const t = useToast()
  return <div className="toast-slot" role="status" aria-live="polite">
    {t && <div key={t.id} className={`toast ${t.error ? 'is-error' : ''}`}>
      <span>{t.text}</span>
      {t.undo && <button onClick={() => { t.undo!(); dismissToast() }}><Undo2 size={18} /> Undo</button>}
      <button className="toast-x" aria-label="Dismiss" onClick={dismissToast}><X size={18} /></button>
    </div>}
  </div>
}

export function Page({ title, info, action, back, children }: { title: ReactNode; info?: Topic; action?: ReactNode; back?: string; children: ReactNode }) {
  return <main className="page">
    <header className="page-head">
      {back && <Link className="back" to={back} aria-label="Back">‹</Link>}
      <h1>{title}</h1>{info && <Info topic={info} />}<span className="grow" />{action}
    </header>
    {children}
  </main>
}

export function Section({ title, info, action, children }: { title: string; info?: Topic; action?: ReactNode; children: ReactNode }) {
  return <section className="section">
    <header><h2>{title}</h2>{info && <Info topic={info} />}<span className="grow" />{action}</header>
    {children}
  </section>
}

export const Empty = ({ children, action }: { children: ReactNode; action?: ReactNode }) => <div className="empty"><p>{children}</p>{action}</div>

/** Loading, failed and empty states for a list, so no screen forgets one. */
export function Loaded<T>({ q, children }: { q: { data?: T; error: Error | null; refetch: () => unknown }; children: (d: T) => ReactNode }) {
  if (q.data !== undefined) return <>{children(q.data)}</>
  if (q.error) return <Empty action={<button className="btn" onClick={() => q.refetch()}>Try again</button>}>{q.error.message}</Empty>
  return <div className="skeleton" aria-label="Loading"><i /><i /><i /><i /></div>
}

/** Days left, styled like the date stamp on a package. */
export function Stamp({ date, tone }: { date: string | null | undefined; tone: Tone }) {
  if (!date || isNever(date)) return <span className="stamp none" aria-label="Never expires"><b>∞</b></span>
  const n = daysUntil(date)
  const a = Math.abs(n)
  const [v, u] = a < 100 ? [a, a === 1 ? 'day' : 'days'] : a < 700 ? [Math.round(a / 30.4), 'mo'] : [Math.round(a / 365), 'yrs']
  return <span className={`stamp ${tone}`} title={formatDate(date)} aria-label={relative(date)}><b>{n === 0 ? '0' : v}</b><small>{n < 0 ? `${u} ago` : u}</small></span>
}

export function Thumb({ group = 'productpictures', file, name }: { group?: 'productpictures' | 'recipepictures'; file: string | null; name: string }) {
  const [bad, setBad] = useState(false)
  return file && !bad
    ? <img className="thumb" src={pictureUrl(group, file, 160)} alt="" loading="lazy" onError={() => setBad(true)} />
    : <span className="thumb letter" aria-hidden>{name.replace(/^[^\p{L}\p{N}]+/u, '').slice(0, 1).toUpperCase()}</span>
}

export function Stepper({ value, onChange, step = 1, min = 0, label, autoFocus }: { value: string; onChange: (v: string) => void; step?: number; min?: number; label: string; autoFocus?: boolean }) {
  const n = parseNum(value)
  const move = (d: number) => onChange(String(Math.max(min, Math.round(((Number.isFinite(n) ? n : 0) + d) * 1000) / 1000)))
  return <div className="stepper">
    <button type="button" aria-label="Less" onClick={() => move(-step)}><Minus /></button>
    <input inputMode="decimal" aria-label={label} value={value} autoFocus={autoFocus} onFocus={(e) => e.target.select()} onChange={(e) => onChange(e.target.value)} />
    <button type="button" aria-label="More" onClick={() => move(step)}><Plus /></button>
  </div>
}
/** Accepts both 1.5 and 1,5. Empty or invalid input gives NaN. */
export const parseNum = (s: string) => (s.trim() === '' ? NaN : Number(s.replace(',', '.')))

export function Choice<T extends string | number | null>({ options, value, onChange, label }: { options: { value: T; label: string; hint?: string }[]; value: T; onChange: (v: T) => void; label: string }) {
  return <div className="choices" role="radiogroup" aria-label={label}>
    {options.map((o) => <button type="button" role="radio" aria-checked={o.value === value} key={String(o.value)} onClick={() => onChange(o.value)}>
      <span>{o.label}</span>{o.hint && <small>{o.hint}</small>}
    </button>)}
  </div>
}

export function Segments<T extends string>({ options, value, onChange, label }: { options: { value: T; label: string }[]; value: T; onChange: (v: T) => void; label: string }) {
  return <div className="segments" role="radiogroup" aria-label={label}>
    {options.map((o) => <button type="button" role="radio" aria-checked={o.value === value} key={o.value} onClick={() => onChange(o.value)}>{o.label}</button>)}
  </div>
}

export function Switch({ checked, onChange, label, hint, info }: { checked: boolean; onChange: (v: boolean) => void; label: string; hint?: string; info?: Topic }) {
  return <div className="switch-row"><label className="switch"><span><b>{label}</b>{hint && <small>{hint}</small>}</span>
    <input type="checkbox" role="switch" checked={checked} onChange={(e) => onChange(e.target.checked)} /></label>{info && <Info topic={info} />}</div>
}

/** Red is for deletes and unsafe actions. Pass tone="primary" for an everyday action that can be undone. */
export function Confirm({ title, text, yes, onYes, onClose, tone = 'danger' }: { title: string; text: string; yes: string; onYes: () => Promise<unknown>; onClose: () => void; tone?: 'danger' | 'primary' }) {
  const [busy, setBusy] = useState(false)
  return <Sheet title={title} onClose={onClose} footer={<>
    <button className="btn" onClick={onClose}>Cancel</button>
    <button className={`btn ${tone}`} disabled={busy} onClick={async () => { setBusy(true); await onYes(); onClose() }}>{yes}</button>
  </>}><p>{text}</p></Sheet>
}
