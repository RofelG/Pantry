import { Plus, Trash2 } from 'lucide-react'
import { memo, useCallback, useDeferredValue, useEffect, useMemo, useRef, useState, type CSSProperties, type MouseEvent, type PointerEvent, type ReactNode } from 'react'
import { Link, useSearchParams } from 'react-router'
import { grocy } from '../lib/api.ts'
import { act, active, qty, undoStock, useG, useMaster, useObjects, useSoonDays } from '../lib/data.ts'
import { directionLock, dragOffset, labelAtEdge, REVEAL, restOffset, snapTo, type Rest } from '../lib/swipe.ts'
import { consumeBody, deleteBody, deleteTargets, inPlace, usedUp } from '../lib/stock.ts'
import type { LogRow, Product, StockLocation, StockRow, Unit, Volatile } from '../lib/types.ts'
import { tone } from '../lib/urgency.ts'
import { Confirm, Empty, Loaded, Page, Sheet, Stamp, Thumb } from '../ui/base.tsx'
import { matches, ProductSearch, SearchBox } from '../ui/pickers.tsx'
import { NewProductWizard } from '../ui/NewProductWizard.tsx'
import { StockWizard } from '../ui/StockWizard.tsx'
import '../stock.css'

const filters = [
  { value: '', label: 'All' }, { value: 'soon', label: 'Use soon' }, { value: 'past', label: 'Past date' },
  { value: 'low', label: 'Running low' }, { value: 'opened', label: 'Opened' }, { value: 'out', label: 'Out of stock' },
] as const
const sorts = { name: 'Name', date: 'Date', amount: 'Amount' }
type Sort = keyof typeof sorts
type Item = { product: Product; amount: number; opened: number; date: string | null; due: 1 | 2 }

export default function Stock() {
  const stock = useG<StockRow[]>('/stock')
  const volatile = useG<Volatile>('/stock/volatile')
  const { groups, locations, units, products } = useMaster()
  const places = useObjects<StockLocation>('stock_current_locations').data
  const soon = useSoonDays()
  const [params, setParams] = useSearchParams()
  const q = params.get('q') ?? ''
  const filter = params.get('f') ?? ''
  const place = Number(params.get('place'))
  const group = Number(params.get('group'))
  const [sort, setSort] = useState<Sort>(() => (localStorage.getItem('stockSort') as Sort) in sorts ? localStorage.getItem('stockSort') as Sort : 'name')
  const [adding, setAdding] = useState(false)
  const [creating, setCreating] = useState<string | null>(null)
  const [addId, setAddId] = useState<number | null>(null)
  const [using, setUsing] = useState<UseAsk | null>(null)
  const consuming = useRef(false)
  const [removing, setRemoving] = useState<DeleteAsk | null>(null)
  const deletingNow = useRef(false)
  const askUse = useCallback((ask: UseAsk) => setUsing(ask), [])
  // Sub products are looked up in the whole stock, not the filtered list, so a filter cannot hide part of the delete.
  const askDelete = useCallback((ask: Omit<DeleteAsk, 'targets'>) => setRemoving({ ...ask, targets: deleteTargets(stock.data ?? [], ask.product.id) }), [stock.data])
  const search = useDeferredValue(q)

  const set = (key: string, value: string) => setParams((p) => {
    if (value) p.set(key, value)
    else p.delete(key)
    return p
  }, { replace: true })

  // Sub products of each parent, so a parent's place can follow the stock of its sub products.
  const subs = useMemo(() => {
    const m = new Map<number, number[]>()
    for (const p of products.values()) if (p.parent_product_id) m.set(p.parent_product_id, [...m.get(p.parent_product_id) ?? [], p.id])
    return m
  }, [products])

  const items = useMemo(() => {
    const v = volatile.data
    const only = filter === 'soon' ? v?.due_products : filter === 'past' ? [...v?.overdue_products ?? [], ...v?.expired_products ?? []] : undefined
    const ids = filter === 'low' ? new Set(v?.missing_products.map((m) => m.id)) : only && new Set(only.map((r) => r.product_id))
    const held: Item[] = (stock.data ?? []).map((r) => ({ product: r.product, amount: r.amount_aggregated, opened: r.amount_opened, date: r.best_before_date, due: r.due_type }))
    // Grocy leaves a used-up product out of /stock, so it is only listed when asked for by name or by the Out of stock filter.
    const gone = stock.data && (filter === 'out' || (search && !filter))
      ? usedUp(products.values(), stock.data).map((p): Item => ({ product: p, amount: 0, opened: 0, date: null, due: p.due_type })) : []
    const all: Item[] = filter === 'out' ? gone : [...held, ...gone]
    if (filter === 'low') {
      const have = new Set(all.map((i) => i.product.id))
      for (const m of v?.missing_products ?? []) if (!have.has(m.id)) all.push({ product: m.product, amount: 0, opened: 0, date: null, due: m.product.due_type })
    }
    return all
      .filter((i) => (!ids || ids.has(i.product.id)) && (filter !== 'opened' || i.opened > 0)
        && (!place || inPlace(i.product, subs.get(i.product.id) ?? [], place, places)) && (!group || i.product.product_group_id === group)
        && (search ? matches(i.product.name, search) : filter || !i.product.hide_on_stock_overview))
      .sort((a, b) => (sort === 'date' ? (a.date ?? '9999').localeCompare(b.date ?? '9999') : sort === 'amount' ? a.amount - b.amount : 0)
        || a.product.name.localeCompare(b.product.name))
  }, [stock.data, volatile.data, products, subs, places, filter, place, group, search, sort])

  const add = (id: number) => { setAdding(false); setAddId(id) }
  const create = (name: string) => { setAdding(false); setCreating(name) }
  const from = params.size ? `?${params}` : ''

  return <Page title="Stock" info="stock" action={<button type="button" className="btn primary small" onClick={() => setAdding(true)}><Plus size={18} /> Add to stock</button>}>
    <SearchBox value={q} onChange={(v) => set('q', v)} placeholder="Search your stock" />
    <div className="chips" role="group" aria-label="Show">
      {filters.map((f) => <button type="button" className="chip" key={f.value} aria-pressed={f.value === filter} onClick={() => set('f', f.value)}>{f.label}</button>)}
    </div>
    <div className="filter-row">
      <select aria-label="Place" value={place || ''} onChange={(e) => set('place', e.target.value)}>
        <option value="">Any place</option>{active(locations).map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
      </select>
      <select aria-label="Product group" value={group || ''} onChange={(e) => set('group', e.target.value)}>
        <option value="">Any group</option>{active(groups).map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
      </select>
      <select aria-label="Sort by" value={sort} onChange={(e) => { localStorage.setItem('stockSort', e.target.value); setSort(e.target.value as Sort) }}>
        {Object.entries(sorts).map(([k, label]) => <option key={k} value={k}>By {label.toLowerCase()}</option>)}
      </select>
    </div>
    <Loaded q={stock}>{() => items.length
      ? <List items={items} units={units} soon={soon} from={from} onAsk={askUse} onDelete={askDelete} />
      : <Empty action={params.size
          ? <button type="button" className="btn" onClick={() => setParams({}, { replace: true })}>Show everything</button>
          : <button type="button" className="btn primary" onClick={() => setAdding(true)}>Add to stock</button>}>
          {params.size ? 'Nothing matches.' : 'Your stock is empty.'}
        </Empty>}</Loaded>

    {adding && <Sheet title="Add to stock" size="tall" onClose={() => setAdding(false)}
      footer={<button type="button" className="btn" onClick={() => create('')}>Create a new product</button>}>
      <ProductSearch onPick={add} onText={create} textLabel="Create" />
    </Sheet>}
    {creating !== null && <NewProductWizard name={creating || undefined} onClose={() => setCreating(null)} onCreated={setAddId} />}
    {addId !== null && <StockWizard mode="add" productId={addId} onClose={() => setAddId(null)} />}
    {removing && <Confirm title={`Delete all ${removing.product.name}?`} yes="Delete" onClose={() => { setRemoving(null); deletingNow.current = false }}
      text={`All ${qty(removing.amount, removing.unit)} will be removed from your stock. The product itself stays, and you can undo this.${
        removing.targets.some((t) => t.product.id !== removing.product.id)
          ? ` This includes ${removing.targets.filter((t) => t.product.id !== removing.product.id).map((t) => t.product.name).join(', ')}.` : ''}`}
      onYes={() => {
        // A second tap while the first is still running must not send the requests twice.
        if (deletingNow.current) return Promise.resolve()
        deletingNow.current = true
        return act(() => removeAll(removing.targets), (groups) => ({ text: `Deleted all ${removing.product.name}`, undo: () => undoAll(groups) }))
      }} />}
    {using && <Confirm tone="primary" title={`Use ${using.label}?`} yes="Use" onClose={() => { setUsing(null); consuming.current = false }}
      text={using.left > 0 ? `You will have ${qty(using.left, using.unit)} left.` : 'That is the last of it.'}
      onYes={() => {
        // A second tap while the first is still running must not use the stock twice.
        if (consuming.current) return Promise.resolve()
        consuming.current = true
        return act(() => grocy.post<LogRow[]>(`/stock/products/${using.product.id}/consume`, consumeBody(using.product, using.quick)),
          (rows) => ({ text: `Used ${qty(using.quick, using.unit)} of ${using.product.name}`, undo: undoStock(rows) }))
      }} />}
  </Page>
}

/** Empties each product in turn. If one fails, the ones already emptied are put back, so nothing is left half deleted. */
async function removeAll(targets: StockRow[]): Promise<LogRow[][]> {
  const done: LogRow[][] = []
  try {
    for (const t of targets) done.push(await grocy.post<LogRow[]>(`/stock/products/${t.product.id}/inventory`, deleteBody(t.product)))
  } catch (e) {
    await undoAll(done).catch(() => undefined)
    throw e
  }
  return done
}

/** One Undo reverses every booking of the delete, newest first. */
async function undoAll(groups: LogRow[][]) {
  for (const rows of [...groups].reverse()) await undoStock(rows)?.()
}

/** What the Use button is asking about: the usual amount, and what would be left after it. */
interface UseAsk { product: Product; unit: Unit | undefined; quick: number; left: number; label: string }
interface DeleteAsk { product: Product; unit: Unit | undefined; amount: number; targets: StockRow[] }

/**
 * A row that slides left to reveal Delete, as in Apple Mail. Pointer events (touch and pen only) follow the finger.
 * A release animates to the nearest of closed, short and full. Full opens the same confirmation as tapping Delete,
 * once the row has finished moving. Nothing waits on transitionend, so a hidden tab cannot leave a row stuck.
 */
function SwipeRow({ hasStock, label, onDelete, children }: { hasStock: boolean; label: string; onDelete: () => void; children: ReactNode }) {
  const row = useRef<HTMLLIElement>(null)
  const [rest, setRest] = useState<Rest>('closed')
  const [drag, setDrag] = useState<number | null>(null)
  const [width, setWidth] = useState(0)
  const gesture = useRef<{ id: number; x: number; y: number; from: number; width: number; lock: 'pending' | 'horizontal' | 'vertical'; left: number } | null>(null)
  const fingers = useRef(0)
  // A second finger ends the gesture; nothing starts again until every finger has lifted.
  const spoiled = useRef(false)
  // A drag must not also count as a tap on the content.
  const dragged = useRef(false)
  const timer = useRef(0)
  useEffect(() => () => window.clearTimeout(timer.current), [])
  // A touch anywhere else closes an open row, as in Mail. Capture, so it runs before the other row starts moving.
  useEffect(() => {
    if (rest === 'closed') return
    const outside = (e: Event) => { if (!row.current?.contains(e.target as Node)) setRest('closed') }
    document.addEventListener('pointerdown', outside, true)
    return () => document.removeEventListener('pointerdown', outside, true)
  }, [rest])
  if (!hasStock) return <li className="row stock-row"><div className="stock-main">{children}</div></li>

  const settle = (next: Rest) => {
    window.clearTimeout(timer.current)
    setRest(next)
    if (next === 'full') {
      // Matches the .35s slide in stock.css. The row closes behind the dialog, so it is never left open.
      timer.current = window.setTimeout(() => { setRest('closed'); onDelete() }, 350)
    }
  }
  const down = (e: PointerEvent<HTMLLIElement>) => {
    fingers.current++
    dragged.current = false
    if (e.pointerType === 'mouse') return
    if (gesture.current) {
      gesture.current = null
      spoiled.current = true
      setDrag(null)
      return
    }
    if (spoiled.current) return
    const w = e.currentTarget.clientWidth
    setWidth(w)
    const from = restOffset(rest, w)
    gesture.current = { id: e.pointerId, x: e.clientX, y: e.clientY, from, width: w, lock: 'pending', left: from }
  }
  const move = (e: PointerEvent<HTMLLIElement>) => {
    const g = gesture.current
    if (!g || e.pointerId !== g.id) return
    if (g.lock === 'pending') {
      g.lock = directionLock(e.clientX - g.x, e.clientY - g.y)
      if (g.lock === 'vertical') {
        gesture.current = null
        return
      }
      if (g.lock === 'pending') return
      e.currentTarget.setPointerCapture(e.pointerId)
      dragged.current = true
      // Measure from the lock point, so the content does not jump by the distance moved so far.
      g.x = e.clientX
    }
    g.left = dragOffset(g.from, e.clientX - g.x, g.width)
    setDrag(g.left)
  }
  const up = (e: PointerEvent<HTMLLIElement>) => {
    fingers.current = Math.max(0, fingers.current - 1)
    if (fingers.current === 0) spoiled.current = false
    const g = gesture.current
    if (!g || e.pointerId !== g.id) return
    gesture.current = null
    setDrag(null)
    if (g.lock === 'horizontal') settle(snapTo(g.left, g.width))
  }
  const cancel = (e: PointerEvent<HTMLLIElement>) => {
    fingers.current = Math.max(0, fingers.current - 1)
    if (fingers.current === 0) spoiled.current = false
    if (gesture.current?.id === e.pointerId) gesture.current = null
    setDrag(null)
  }
  // Capture, so a drag or a tap on a revealed row never reaches the link or the Use button.
  const click = (e: MouseEvent<HTMLLIElement>) => {
    if (dragged.current) {
      dragged.current = false
      e.preventDefault()
      e.stopPropagation()
      return
    }
    const button = (e.target as HTMLElement).closest('.stock-delete')
    if (rest !== 'closed' && !button) {
      e.preventDefault()
      e.stopPropagation()
      setRest('closed')
    }
  }

  const moving = drag !== null
  const offset = Math.max(0, drag ?? restOffset(rest, width))
  const edge = labelAtEdge(offset, width)
  return <li ref={row} className="row stock-row stock-swipe"
    onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={cancel} onClickCapture={click}
    onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setRest('closed') }}>
    <div className={`stock-main ${moving ? 'dragging' : ''}`} style={{ transform: `translateX(${-(drag ?? restOffset(rest, width))}px)` }}>{children}</div>
    <div className={`stock-reveal ${moving ? 'dragging' : ''}`} style={{ width: offset }} />
    <button type="button" className={`stock-delete ${moving ? 'dragging' : ''} ${edge ? 'at-edge' : ''}`} aria-label={label}
      style={{ left: edge ? `calc(100% - ${offset}px)` : `calc(100% - ${REVEAL}px)`, '--jump': `${Math.max(0, offset - REVEAL)}px` } as CSSProperties}
      onClick={() => { setRest('closed'); onDelete() }}
      onFocus={() => setRest('short')}><Trash2 size={20} aria-hidden /><span>Delete</span></button>
  </li>
}

const List = memo(function List({ items, units, soon, from, onAsk, onDelete }: {
  items: Item[]; units: Map<number, Unit>; soon: number; from: string; onAsk: (ask: UseAsk) => void; onDelete: (ask: Omit<DeleteAsk, 'targets'>) => void
}) {
  return <ul className="rows">
    {items.map(({ product, amount, opened, date, due }) => {
      const unit = units.get(product.qu_id_stock)
      const quick = Math.min(product.quick_consume_amount || 1, amount)
      return <SwipeRow key={product.id} hasStock={amount > 0} label={`Delete all ${product.name}`} onDelete={() => onDelete({ product, unit, amount })}>
        <Link className="row-tap" to={`/stock/${product.id}`} state={{ from }}>
          <Thumb file={product.picture_file_name} name={product.name} />
          <span className="row-main"><b>{product.name}</b><small>{amount > 0 ? qty(amount, unit) : 'None left'}{opened > 0 && ` · ${qty(opened)} opened`}</small></span>
          {amount > 0 && <Stamp date={date} tone={tone(date, due, soon)} />}
        </Link>
        <button type="button" className="row-act" disabled={quick <= 0} aria-label={`Use ${qty(quick, unit)} of ${product.name}`}
          onClick={() => onAsk({ product, unit, quick, left: amount - quick, label: qty(quick, unit) + ' of ' + product.name })}>Use</button>
      </SwipeRow>
    })}
  </ul>
})
