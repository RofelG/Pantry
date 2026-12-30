import { useRef, useState } from 'react'
import { useNavigate } from 'react-router'
import { ApiError, grocy } from '../lib/api.ts'
import { act, qty, undoStock, useFlag, useMaster, useShoppingListId } from '../lib/data.ts'
import { NEVER, today } from '../lib/dates.ts'
import { barcodeVariants, consumeBody, defaultDueDate, isTare, printedBarcode, round } from '../lib/stock.ts'
import type { LogRow, ProductDetails } from '../lib/types.ts'
import { Page, Section, Segments, Sheet, Switch } from '../ui/base.tsx'
import { NewProductWizard } from '../ui/NewProductWizard.tsx'
import { ProductPicker } from '../ui/pickers.tsx'
import { ScannerView } from '../ui/ScannerView.tsx'
import { fetchFactor, StockWizard, type StockMode } from '../ui/StockWizard.tsx'
import { toast } from '../ui/toast.ts'
import '../stock.css'

type Mode = 'add' | 'use' | 'open' | 'list' | 'look'
const modes: { value: Mode; label: string }[] = [
  { value: 'add', label: 'Add' }, { value: 'use', label: 'Use' }, { value: 'open', label: 'Open' }, { value: 'list', label: 'List' }, { value: 'look', label: 'Look up' },
]
type Job = { mode: StockMode; productId: number; name: string; amount?: number; quId?: number }
type Recent = { key: number; id: number; name: string; text: string }
let history: Recent[] = []

export default function Scan() {
  const navigate = useNavigate()
  const { units, locations } = useMaster()
  const flag = useFlag()
  const listId = useShoppingListId()
  const [mode, setMode] = useState<Mode>(() => modes.find((m) => m.value === localStorage.getItem('scanMode'))?.value ?? 'add')
  const [quick, setQuick] = useState(false)
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [job, setJob] = useState<Job | null>(null)
  const [unknown, setUnknown] = useState<string | null>(null)
  const [step, setStep] = useState<'ask' | 'link' | 'create'>('ask')
  const [recent, setRecent] = useState(history)
  const working = useRef(false)
  // A cancelled scan may be read again after a moment; a saved one must leave the view first.
  const [cancelled, setCancelled] = useState(false)
  const saved = useRef(false)
  const endScan = () => {
    setCancelled(!saved.current)
    saved.current = false
  }

  const remember = (id: number, name: string, text: string) => {
    history = [{ key: Date.now(), id, name, text }, ...history].slice(0, 8)
    setRecent(history)
  }

  /** Saves at once with the usual values. False when the person has to be asked. */
  const quickly = async (d: ProductDetails, amount: number | undefined) => {
    const p = d.product
    if (isTare(p) || mode === 'look') return false
    const buying = async () => amount ?? await fetchFactor(p.id, p.qu_id_purchase, p.qu_id_stock) ?? 1
    let send: () => Promise<LogRow[]>
    let text: string
    const say = (n: number) => qty(n, units.get(p.qu_id_stock))
    if (mode === 'add') {
      const due = flag('STOCK_BEST_BEFORE_DATE_TRACKING') ? defaultDueDate(p, locations.get(p.location_id)?.is_freezer === 1, today()) : NEVER
      if (due === null) return false
      const n = await buying()
      text = `Added ${say(n)}`
      send = () => grocy.post(`/stock/products/${p.id}/add`, { amount: n, best_before_date: due, transaction_type: 'purchase', ...(flag('STOCK_LOCATION_TRACKING') && { location_id: p.location_id }) })
    } else if (mode === 'list') {
      const n = await buying()
      text = `Listed ${say(n)}`
      send = () => grocy.post('/stock/shoppinglist/add-product', { product_id: p.id, list_id: listId, product_amount: n, qu_id: p.qu_id_purchase })
    } else {
      const have = mode === 'use' ? d.stock_amount_aggregated : round(d.stock_amount - d.stock_amount_opened)
      const n = Math.min(amount ?? ((mode === 'use' ? p.quick_consume_amount : p.quick_open_amount) || 1), have)
      if (n <= 0) {
        toast(mode === 'use' ? `You have no ${p.name}.` : `There is no unopened ${p.name}.`, { error: true })
        return true
      }
      text = `${mode === 'use' ? 'Used' : 'Opened'} ${say(n)}`
      send = () => mode === 'use'
        ? grocy.post(`/stock/products/${p.id}/consume`, consumeBody(p, n))
        : grocy.post(`/stock/products/${p.id}/open`, { amount: n, allow_subproduct_substitution: true })
    }
    if (await act(send, (rows) => ({ text: `${text} of ${p.name}`, undo: undoStock(rows) }))) remember(p.id, p.name, text)
    return true
  }

  const lookUp = async (variants: string[]): Promise<ProductDetails> => {
    const [first, ...others] = variants
    try {
      return await grocy.get<ProductDetails>(`/stock/products/by-barcode/${encodeURIComponent(first)}`)
    } catch (e) {
      if (others.length && e instanceof ApiError && e.status === 400) return lookUp(others)
      throw e
    }
  }

  const handle = async (value: string) => {
    const barcode = value.trim()
    if (!barcode || working.current) return
    setCancelled(false)
    working.current = true
    setBusy(true)
    try {
      const variants = barcodeVariants(barcode)
      const d = await lookUp(variants)
      const p = d.product
      if (mode === 'look') {
        remember(p.id, p.name, 'Looked up')
        navigate(`/stock/${p.id}`)
        return
      }
      const wanted = variants.map((v) => v.toLowerCase())
      const match = d.product_barcodes.find((b) => wanted.includes(b.barcode.toLowerCase()))
      const quId = match?.qu_id ?? undefined
      const factor = quId ? await fetchFactor(p.id, quId, p.qu_id_stock) : 1
      const amount = match?.amount && factor ? round(match.amount * factor) : undefined
      if (!quick || !await quickly(d, amount)) setJob({ mode, productId: p.id, name: p.name, amount, quId })
    } catch (e) {
      if (e instanceof ApiError && e.status === 400) {
        setStep('ask')
        setUnknown(printedBarcode(barcode))
      } else toast(e instanceof Error ? e.message : 'That did not work.', { error: true })
    } finally {
      working.current = false
      setBusy(false)
    }
  }

  const link = async (productId: number) => {
    const barcode = unknown!
    setCancelled(false)
    setUnknown(null)
    if (await act(() => grocy.post('/objects/product_barcodes', { product_id: productId, barcode }), 'Barcode linked')) await handle(barcode)
  }

  return <Page title="Scan" info="scan">
    <Segments label="What should a scan do?" options={modes} value={mode} onChange={(m) => { localStorage.setItem('scanMode', m); setMode(m) }} />
    <ScannerView onCode={handle} paused={busy || !!job || unknown !== null} cancelled={cancelled} />
    <form className="code-row" onSubmit={(e) => { e.preventDefault(); void handle(code); setCode('') }}>
      <input aria-label="Barcode number" placeholder="Type a barcode number" value={code} onChange={(e) => setCode(e.target.value)}
        autoFocus={matchMedia('(pointer: fine)').matches} enterKeyHint="go" autoComplete="off" />
      <button type="submit" className="btn" disabled={!code.trim() || busy}>Go</button>
    </form>
    {mode !== 'look' && <Switch checked={quick} onChange={setQuick} label="Quick scan" hint="Save each scan at once" info="quickScan" />}
    {recent.length > 0 && <Section title="Just scanned">
      <ul className="rows">{recent.map((r) => <li key={r.key}>
        <button type="button" className="row" onClick={() => navigate(`/stock/${r.id}`)}><span className="row-main"><b>{r.name}</b><small>{r.text}</small></span></button>
      </li>)}</ul>
    </Section>}

    {job && <StockWizard mode={job.mode} productId={job.productId} amount={job.amount} quId={job.quId}
      onClose={() => { endScan(); setJob(null) }} onDone={() => { saved.current = true; remember(job.productId, job.name, { add: 'Added', use: 'Used', open: 'Opened', list: 'Put on the list', move: 'Moved', count: 'Counted' }[job.mode]) }} />}
    {unknown !== null && step === 'ask' && <Sheet title="Unknown barcode" info="newBarcode" onClose={() => { setCancelled(true); setUnknown(null) }}>
      <p>Barcode <b>{unknown}</b> is not linked to a product yet.</p>
      <div className="sheet-options">
        <button type="button" className="btn primary wide" onClick={() => setStep('link')}>Link to a product I have</button>
        <button type="button" className="btn wide" onClick={() => setStep('create')}>Create a new product</button>
      </div>
    </Sheet>}
    {unknown !== null && step === 'link' && <ProductPicker title="Link to which product?" onClose={() => setStep('ask')} onPick={link} />}
    {unknown !== null && step === 'create' && <NewProductWizard barcode={unknown} onClose={() => { endScan(); setUnknown(null) }} onCreated={() => { saved.current = true; void handle(unknown) }} />}
  </Page>
}
