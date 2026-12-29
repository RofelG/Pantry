import { Trash2 } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import DOMPurify from 'dompurify'
import { act } from '../lib/data.ts'
import { grocy, pictureUrl, uploadPicture } from '../lib/api.ts'
import type { Topic } from '../lib/help.ts'
import { Confirm, Info, parseNum, Sheet, Switch } from './base.tsx'
import { DateField } from './DatePicker.tsx'
import { toast } from './toast.ts'

export type Row = Record<string, unknown>
export interface Field {
  key: string; label: string; type?: 'text' | 'number' | 'select' | 'switch' | 'date' | 'long' | 'rich' | 'picture' | 'heading'
  options?: { value: string | number; label: string }[]; required?: boolean; info?: Topic; hint?: string
  /** Value for new records. */
  initial?: unknown
  show?: (v: Row) => boolean
}

export const clean = (html: string) => DOMPurify.sanitize(html, { USE_PROFILES: { html: true }, FORBID_TAGS: ['style', 'form', 'input', 'button'], FORBID_ATTR: ['style', 'class', 'id'] })
export const Html = ({ html }: { html: string }) => <div className="rich" dangerouslySetInnerHTML={{ __html: clean(html) }} />

export function RichText({ value, onChange, label }: { value: string; onChange: (v: string) => void; label: string }) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => { ref.current!.innerHTML = clean(value) }, []) // The browser owns the content after this.
  return <div ref={ref} className="rich-edit rich" contentEditable suppressContentEditableWarning role="textbox" aria-multiline aria-label={label}
    onPaste={(e) => { e.preventDefault(); document.execCommand('insertText', false, e.clipboardData.getData('text/plain')) }}
    onInput={(e) => onChange(clean(e.currentTarget.innerHTML))} />
}

export function PictureField({ group, value, onChange, label }: { group: 'productpictures' | 'recipepictures'; value: string | null; onChange: (v: string | null) => void; label: string }) {
  const [busy, setBusy] = useState(false)
  return <div className="picture-field">
    {value && <img src={pictureUrl(group, value, 400)} alt="" />}
    <label className="btn">{busy ? 'Uploading…' : value ? 'Replace photo' : label}
      <input type="file" accept="image/*" hidden disabled={busy} onChange={async (e) => {
        const f = e.target.files?.[0]
        if (!f) return
        setBusy(true)
        try { onChange(await uploadPicture(group, f)) } catch (err) { toast((err as Error).message, { error: true }) }
        setBusy(false)
      }} /></label>
    {value && <button type="button" className="btn quiet" onClick={() => onChange(null)}>Remove</button>}
  </div>
}

/** One long form, used for master data. */
export function EntityForm({ entity, noun, fields, row, defaults, onClose, onSaved, onDeleted, inUse }: { entity: string; noun: string; fields: Field[]; row?: Row; defaults?: Row; onClose: () => void; onSaved?: (id: number) => void; onDeleted?: () => void
  /** Why this record should not be deleted, or null when it is safe. */
  inUse?: (id: number) => Promise<string | null> }) {
  const [v, setV] = useState<Row>(() => Object.fromEntries(fields.filter((f) => f.type !== 'heading').map((f) => {
    const x = row ? row[f.key] : defaults?.[f.key] ?? f.initial
    return [f.key, f.type === 'number' ? (x == null ? '' : String(x)) : x ?? null]
  })))
  const [busy, setBusy] = useState(false)
  const [asking, setAsking] = useState(false)
  const [checking, setChecking] = useState(false)
  const [keep, setKeep] = useState<string>()
  const canHide = fields.some((f) => f.key === 'active') && row?.active !== 0
  const askDelete = async () => {
    setChecking(true)
    try {
      const reason = (await inUse?.(Number(row!.id))) ?? null
      if (reason) setKeep(reason)
      else setAsking(true)
    } catch (e) {
      toast((e as Error).message, { error: true })
    }
    setChecking(false)
  }
  const set = (k: string, x: unknown) => setV((o) => ({ ...o, [k]: x }))
  const visible = fields.filter((f) => !f.show || f.show(v))
  const bad = (f: Field) => (f.required && (v[f.key] == null || String(v[f.key]).trim() === '')) || (f.type === 'number' && !!v[f.key] && !Number.isFinite(parseNum(String(v[f.key]))))
  const invalid = visible.some(bad)
  const save = async () => {
    setBusy(true)
    const body: Row = {}
    for (const f of visible) {
      if (f.type === 'heading') continue
      const x = v[f.key]
      const out = f.type === 'number' ? (x === '' || x == null ? null : parseNum(String(x))) : f.type === 'switch' ? (x ? 1 : 0) : typeof x === 'string' && x.trim() === '' ? null : x
      // Send only what changed, so another device's edit to a different field survives.
      if (!row || (out ?? null) !== (row[f.key] ?? null)) body[f.key] = out
    }
    let id = Number(row?.id)
    const ok = !Object.keys(body).length || await act(async () => {
      if (row) await grocy.put(`/objects/${entity}/${row.id}`, body)
      else id = Number((await grocy.post<{ created_object_id: string }>(`/objects/${entity}`, { ...defaults, ...body })).created_object_id)
    }, 'Saved')
    setBusy(false)
    if (ok) { onSaved?.(id); onClose() }
  }
  return <Sheet title={row ? `Edit ${noun}` : `New ${noun}`} size="tall" onClose={onClose} footer={<>
    {row && <button className="btn danger-quiet" type="button" aria-label="Delete" disabled={checking} onClick={askDelete}><Trash2 size={20} /></button>}
    <button className="btn primary" type="submit" form="entity" disabled={busy || invalid}>{busy ? 'Saving…' : 'Save'}</button>
  </>}>
    <form id="entity" className="form" onSubmit={(e) => { e.preventDefault(); if (!invalid && !busy) void save() }}>
      {visible.map((f) => {
        const x = v[f.key]
        if (f.type === 'heading') return <h3 key={f.key}>{f.label}</h3>
        if (f.type === 'switch') return <Switch key={f.key} label={f.label} hint={f.hint} info={f.info} checked={!!x} onChange={(b) => set(f.key, b)} />
        const id = `f-${f.key}`
        return <div className="field" key={f.key}>
          <div className="label-row"><label htmlFor={id}>{f.label}{f.required && <em> required</em>}</label>{f.info && <Info topic={f.info} />}</div>
          {f.type === 'select' ? <select id={id} value={x == null ? '' : String(x)} onChange={(e) => {
            const o = f.options!.find((y) => String(y.value) === e.target.value)
            set(f.key, o ? o.value : null)
          }}><option value="">{f.required ? 'Choose…' : 'None'}</option>{f.options!.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</select>
            : f.type === 'date' ? <DateField label={f.label} value={x as string | null} clearable={!f.required} onChange={(d) => set(f.key, d)} />
            : f.type === 'long' ? <textarea id={id} rows={3} value={String(x ?? '')} onChange={(e) => set(f.key, e.target.value)} />
            : f.type === 'rich' ? <RichText label={f.label} value={String(x ?? '')} onChange={(h) => set(f.key, h)} />
            : f.type === 'picture' ? <PictureField group={entity === 'recipes' ? 'recipepictures' : 'productpictures'} label="Add photo" value={x as string | null} onChange={(p) => set(f.key, p)} />
            : <input id={id} inputMode={f.type === 'number' ? 'decimal' : undefined} value={String(x ?? '')} onChange={(e) => set(f.key, e.target.value)} autoComplete="off" />}
          {f.hint && <small className="muted">{f.hint}</small>}
        </div>
      })}
    </form>
    {asking && row && <Confirm title={`Delete ${noun}?`} text={`“${String(row.name ?? row.barcode ?? noun)}” will be removed from Grocy. This cannot be undone.`} yes="Delete" onClose={() => setAsking(false)}
      onYes={async () => { if (await act(() => grocy.del(`/objects/${entity}/${row.id}`), 'Deleted')) { onClose(); onDeleted?.() } }} />}
    {keep && row && <Sheet title={`Keep this ${noun}`} onClose={() => setKeep(undefined)} footer={<>
      <button className="btn" onClick={() => setKeep(undefined)}>Cancel</button>
      {canHide && <button className="btn primary" onClick={async () => {
        if (await act(() => grocy.put(`/objects/${entity}/${row.id}`, { active: 0 }), 'Hidden')) onClose()
      }}>Hide instead of delete</button>}
    </>}>
      <p>{keep}</p>
      <p>Deleting it would leave broken records behind{canHide ? '. Hiding it keeps your history and removes it from new choices.' : '.'}</p>
    </Sheet>}
  </Sheet>
}
