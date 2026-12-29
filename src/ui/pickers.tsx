import { Search } from 'lucide-react'
import { useState } from 'react'
import { active, useMaster } from '../lib/data.ts'
import { Sheet, Thumb } from './base.tsx'

const fold = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
export const matches = (text: string, q: string) => { const t = fold(text); return fold(q).split(/\s+/).every((w) => t.includes(w)) }

export function SearchBox({ value, onChange, placeholder, autoFocus }: { value: string; onChange: (v: string) => void; placeholder: string; autoFocus?: boolean }) {
  return <label className="search"><Search size={20} /><input type="search" enterKeyHint="search" value={value} autoFocus={autoFocus} placeholder={placeholder} aria-label={placeholder} onChange={(e) => onChange(e.target.value)} /></label>
}

export function ProductSearch({ onPick, onText, textLabel, initial = '' }: { onPick: (id: number) => void; onText?: (s: string) => void; textLabel?: string; initial?: string }) {
  const [q, setQ] = useState(initial)
  const { products, groups } = useMaster()
  const list = active(products).filter((p) => !q || matches(p.name, q)).slice(0, 60)
  return <>
    <SearchBox value={q} onChange={setQ} placeholder="Search products" autoFocus />
    <ul className="rows">
      {onText && q.trim() && <li><button type="button" className="row" onClick={() => onText(q.trim())}><span className="thumb letter">+</span><span className="row-main"><b>{textLabel ?? 'Add'} “{q.trim()}”</b></span></button></li>}
      {list.map((p) => <li key={p.id}><button type="button" className="row" onClick={() => onPick(p.id)}><Thumb file={p.picture_file_name} name={p.name} /><span className="row-main"><b>{p.name}</b><small>{groups.get(p.product_group_id ?? 0)?.name}</small></span></button></li>)}
    </ul>
    {!list.length && !onText && <p className="muted">No product matches.</p>}
  </>
}

export function ProductPicker({ title, onPick, onClose }: { title: string; onPick: (id: number) => void; onClose: () => void }) {
  return <Sheet title={title} size="tall" onClose={onClose}><ProductSearch onPick={onPick} /></Sheet>
}
