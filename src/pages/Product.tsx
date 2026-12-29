import { ArrowRightLeft, Calculator, ListPlus, Minus, PackageOpen, Plus, ScanBarcode, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { useLocation, useNavigate, useParams } from 'react-router'
import { grocy, pictureUrl } from '../lib/api.ts'
import { act, num, qty, undoStock, useFlag, useG, useMaster, useMoney, useObjects, useSoonDays } from '../lib/data.ts'
import { formatDate, relative } from '../lib/dates.ts'
import { isTare, printedBarcode } from '../lib/stock.ts'
import type { Barcode, Entry, LogRow, ProductDetails } from '../lib/types.ts'
import { tone } from '../lib/urgency.ts'
import { Empty, Loaded, Page, Section, Sheet, Stamp } from '../ui/base.tsx'
import { EntityForm, type Row } from '../ui/EntityForm.tsx'
import { EntryWizard } from '../ui/EntryWizard.tsx'
import { ScannerView } from '../ui/ScannerView.tsx'
import { StockWizard, type StockMode } from '../ui/StockWizard.tsx'
import { LogList } from './Journal.tsx'
import { useKinds } from './manageKinds.ts'
import '../stock.css'

export default function Product() {
  const id = Number(useParams().id)
  const from = (useLocation().state as { from?: string } | null)?.from ?? ''
  const details = useG<ProductDetails>(`/stock/products/${id}`)
  return <Page title={details.data?.product.name ?? 'Product'} info="product" back={`/stock${from}`}>
    <Loaded q={details}>{(d) => <Details key={id} d={d} />}</Loaded>
  </Page>
}

const actions = [
  ['add', 'Add', Plus], ['use', 'Use', Minus], ['open', 'Open', PackageOpen],
  ['move', 'Move', ArrowRightLeft], ['count', 'Count', Calculator], ['list', 'Shopping list', ListPlus],
] as const

function Details({ d }: { d: ProductDetails }) {
  const p = d.product
  const id = p.id
  const { units, locations } = useMaster()
  const flag = useFlag()
  const money = useMoney()
  const soon = useSoonDays()
  const kinds = useKinds()
  const navigate = useNavigate()
  const entries = useG<Entry[]>(`/stock/products/${id}/entries`)
  const history = useG<{ date: string; price: number; shopping_location?: { name: string } | null }[]>(flag('STOCK_PRICE_TRACKING') ? `/stock/products/${id}/price-history` : null)
  const log = useObjects<LogRow>('stock_log', `product_id=${id}`)
  const [wizard, setWizard] = useState<{ mode: StockMode; entry?: Entry } | null>(null)
  const [picked, setPicked] = useState<Entry | null>(null)
  const [fixing, setFixing] = useState<Entry | null>(null)
  const [editing, setEditing] = useState(false)

  const unit = units.get(p.qu_id_stock)
  const have = d.stock_amount_aggregated
  const tare = isTare(p)
  const datesOn = flag('STOCK_BEST_BEFORE_DATE_TRACKING')
  const hidden = (mode: StockMode) => (mode === 'open' && (p.disable_open === 1 || !flag('STOCK_PRODUCT_OPENED_TRACKING'))) || (mode === 'move' && (tare || !flag('STOCK_LOCATION_TRACKING')))

  const open = (e: Entry) => {
    const amount = Math.min(p.quick_open_amount || 1, e.amount)
    void act(() => grocy.post<LogRow[]>(`/stock/products/${id}/open`, { amount, stock_entry_id: e.stock_id }),
      (rows) => ({ text: `Opened ${qty(amount, unit)} of ${p.name}`, undo: undoStock(rows) }))
  }

  const facts = [
    ['Last bought', d.last_purchased && formatDate(d.last_purchased)],
    ['Last used', d.last_used && formatDate(d.last_used.slice(0, 10))],
    ['Average price', d.avg_price != null && `${money(d.avg_price)} per ${unit?.name ?? 'unit'}`],
    ['Usual shelf life', d.average_shelf_life_days > 0 && `${Math.round(d.average_shelf_life_days)} days`],
    ['Thrown away', `${num(Math.round(d.spoil_rate_percent))}%`],
    ['Value in stock', d.stock_value > 0 && money(d.stock_value)],
  ].filter((f): f is [string, string] => !!f[1])

  return <>
    {p.picture_file_name && <img className="photo" src={pictureUrl('productpictures', p.picture_file_name, 600)} alt="" />}
    <div className="card stock-now">
      <span>
        <b>{have > 0 ? qty(have, unit) : 'None in stock'}</b>
        <small>{d.stock_amount_opened > 0 && `${num(d.stock_amount_opened)} opened. `}{datesOn && d.next_due_date && `Next date ${formatDate(d.next_due_date)}, ${relative(d.next_due_date)}`}</small>
      </span>
      {datesOn && d.next_due_date && <Stamp date={d.next_due_date} tone={tone(d.next_due_date, p.due_type, soon)} />}
    </div>

    <div className="actions">
      {actions.filter(([mode]) => !hidden(mode)).map(([mode, label, Icon]) =>
        <button type="button" className="action" key={mode} disabled={(mode === 'use' || mode === 'open' || mode === 'move') && have <= 0} onClick={() => setWizard({ mode })}><Icon />{label}</button>)}
    </div>

    <Section title="On the shelf" info="entries">
      <Loaded q={entries}>{(list) => list.length
        ? <ul className="rows">{list.map((e) => <li key={e.id}>
            <button type="button" className="row" onClick={() => setPicked(e)}>
              <span className="row-main">
                <b>{qty(e.amount, unit)}{e.open ? <span className="badge warn">Opened</span> : null}</b>
                <small>{[locations.get(e.location_id)?.name, e.purchased_date && `bought ${formatDate(e.purchased_date)}`, e.note].filter(Boolean).join(' · ')}</small>
              </span>
              {datesOn && <Stamp date={e.best_before_date} tone={tone(e.best_before_date, p.due_type, soon)} />}
            </button>
          </li>)}</ul>
        : <Empty action={<button type="button" className="btn primary" onClick={() => setWizard({ mode: 'add' })}>Add to stock</button>}>Nothing on the shelf.</Empty>}</Loaded>
    </Section>

    <Section title="About">
      <dl className="card kv">{facts.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
    </Section>

    {!!history.data?.length && <Section title="Price history" info="price">
      <ul className="rows">{history.data.slice(0, 8).map((h, i) => <li className="row" key={i}>
        <span className="row-main"><b>{money(h.price)}</b><small>{[formatDate(h.date), h.shopping_location?.name].filter(Boolean).join(' · ')}</small></span>
      </li>)}</ul>
    </Section>}

    <Barcodes productId={id} barcodes={d.product_barcodes} />

    <Section title="Recent changes" info="journal">
      <Loaded q={log}>{(rows) => rows.length
        ? <LogList rows={[...rows].sort((a, b) => b.id - a.id).slice(0, 10)} />
        : <Empty>No changes yet.</Empty>}</Loaded>
    </Section>

    <button type="button" className="btn wide" onClick={() => setEditing(true)}>Edit product</button>

    {picked && <Sheet title={`${qty(picked.amount, unit)} of ${p.name}`} onClose={() => setPicked(null)}>
      <div className="sheet-options">
        <button type="button" className="btn primary wide" onClick={() => { setWizard({ mode: 'use', entry: picked }); setPicked(null) }}>Use this</button>
        {!picked.open && !hidden('open') && !tare && <button type="button" className="btn wide" onClick={() => { open(picked); setPicked(null) }}>Mark opened</button>}
        {!hidden('move') && <button type="button" className="btn wide" onClick={() => { setWizard({ mode: 'move', entry: picked }); setPicked(null) }}>Move</button>}
        <button type="button" className="btn wide" onClick={() => { setFixing(picked); setPicked(null) }}>Fix details</button>
      </div>
    </Sheet>}
    {wizard && <StockWizard mode={wizard.mode} entry={wizard.entry} productId={id} onClose={() => setWizard(null)} />}
    {fixing && <EntryWizard entry={fixing} product={p} onClose={() => setFixing(null)} />}
    {editing && <EntityForm {...kinds.products} row={p as unknown as Row} onClose={() => setEditing(false)} onDeleted={() => navigate('/stock', { replace: true })} />}
  </>
}

function Barcodes({ productId, barcodes }: { productId: number; barcodes: Barcode[] }) {
  const [code, setCode] = useState('')
  const [scanning, setScanning] = useState(false)

  const add = async (value: string) => {
    const barcode = printedBarcode(value.trim())
    if (barcode && await act(() => grocy.post('/objects/product_barcodes', { product_id: productId, barcode }), 'Barcode added')) setCode('')
  }
  const remove = (b: Barcode) => act(() => grocy.del(`/objects/product_barcodes/${b.id}`), () => ({
    text: 'Barcode removed',
    undo: () => grocy.post('/objects/product_barcodes', { product_id: productId, barcode: b.barcode, qu_id: b.qu_id, amount: b.amount, shopping_location_id: b.shopping_location_id, note: b.note }),
  }))

  return <Section title="Barcodes" info="scan">
    {barcodes.length > 0 && <ul className="rows">{barcodes.map((b) => <li className="row" key={b.id}>
      <span className="row-main"><b>{b.barcode}</b>{b.note && <small>{b.note}</small>}</span>
      <button type="button" className="row-act" aria-label={`Remove barcode ${b.barcode}`} onClick={() => remove(b)}><Trash2 size={20} /></button>
    </li>)}</ul>}
    <form className="code-row" onSubmit={(e) => { e.preventDefault(); void add(code) }}>
      <input aria-label="Barcode number" placeholder="Barcode number" value={code} onChange={(e) => setCode(e.target.value)} autoComplete="off" />
      <button type="submit" className="btn" disabled={!code.trim()}>Add</button>
      <button type="button" className="btn" aria-label="Scan a barcode" onClick={() => setScanning(true)}><ScanBarcode size={22} /></button>
    </form>
    {scanning && <Sheet title="Scan a barcode" size="tall" onClose={() => setScanning(false)}>
      <ScannerView onCode={(c) => { setScanning(false); void add(c) }} />
    </Sheet>}
  </Section>
}
