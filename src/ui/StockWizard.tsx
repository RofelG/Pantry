import { useState } from 'react'
import { grocy, where } from '../lib/api.ts'
import { act, active, num, qty, undoStock, useConversions, useFlag, useG, useMaster, useMoney, useObjects } from '../lib/data.ts'
import { formatDate, NEVER, relative, today } from '../lib/dates.ts'
import { addAmount, consumeBody, countAmount, defaultDueDate, isTare, round, snap, unitPrice } from '../lib/stock.ts'
import type { Conversion, Entry, Location, LogRow, Named, ProductDetails } from '../lib/types.ts'
import { Choice, Loaded, parseNum, Sheet, Stepper, Switch } from './base.tsx'
import { DateField } from './DatePicker.tsx'
import { Wizard, type Step } from './Wizard.tsx'
import '../stock.css'

export type StockMode = 'add' | 'use' | 'open' | 'move' | 'count' | 'list'
interface Props {
  mode: StockMode; productId: number; amount?: number /* stock unit */; quId?: number; entry?: Entry
  onClose: () => void; onDone?: () => void
}
interface InPlace { location_id: number; amount: number }

/** For actions outside React rendering, such as a scan. Null when the units are not related. */
export async function fetchFactor(productId: number, from: number, to: number): Promise<number | null> {
  if (from === to) return 1
  const rows = await grocy.get<Conversion[]>(`/objects/quantity_unit_conversions_resolved${where(`product_id=${productId}`, `from_qu_id=${from}`, `to_qu_id=${to}`)}`)
  return rows[0]?.factor ?? null
}

export function StockWizard(props: Props) {
  const details = useG<ProductDetails>(`/stock/products/${props.productId}`)
  const entries = useG<Entry[]>(`/stock/products/${props.productId}/entries`)
  const split = useG<InPlace[]>(`/stock/products/${props.productId}/locations`)
  const locations = useObjects<Location>('locations')
  const lists = useObjects<Named>('shopping_lists')
  if (details.data && entries.data && split.data && locations.data && lists.data)
    return <Form {...props} d={details.data} entries={entries.data} split={split.data} lists={lists.data} />
  const waiting = [details, entries, split, locations, lists].find((q) => q.data === undefined)!
  return <Sheet title="One moment" onClose={props.onClose}><Loaded q={waiting}>{() => null}</Loaded></Sheet>
}

const titles: Record<StockMode, string> = { add: 'Add to stock', use: 'Use', open: 'Open', move: 'Move', count: 'Count', list: 'Add to shopping list' }

function Form({ mode, productId, amount: startAmount, quId, entry, onClose, onDone, d, entries, split, lists }: Props & { d: ProductDetails; entries: Entry[]; split: InPlace[]; lists: Named[] }) {
  const { units, locations, stores } = useMaster()
  const conv = useConversions([productId])
  const flag = useFlag()
  const money = useMoney()
  const [typedAmount, setAmount] = useState<string | null>(null)
  const [pickedUnit, setUnit] = useState<number | null>(null)
  const [date, setDate] = useState<string | null>(null)
  const [place, setPlace] = useState<number | null>(null)
  const [pickedFrom, setFrom] = useState<number | null>(null)
  const [total, setTotal] = useState('')
  const [store, setStore] = useState<number | null | undefined>(undefined)
  const [spoiled, setSpoiled] = useState(false)
  const [entryId, setEntryId] = useState<number | null>(entry?.id ?? null)
  const [note, setNote] = useState('')
  const [pickedList, setList] = useState<number | null>(null)

  const product = d.product
  const tare = isTare(product)
  const stockUnit = product.qu_id_stock
  const wanted = pickedUnit ?? quId ?? (mode === 'add' || mode === 'list' ? product.qu_id_purchase : mode === 'use' || mode === 'open' ? product.qu_id_consume : stockUnit)
  const unit = !tare && conv.factor(productId, wanted, stockUnit) !== null ? wanted : stockUnit
  const factor = conv.factor(productId, unit, stockUnit) ?? 1
  const unitName = (n: number) => qty(n, units.get(unit))
  const inStockUnit = (n: number) => qty(n, units.get(stockUnit))

  const fromId = entry?.location_id ?? pickedFrom
    ?? (split.find((s) => s.location_id === product.default_consume_location_id) ?? split.find((s) => s.location_id === product.location_id) ?? split[0])?.location_id
    ?? product.location_id
  const chosen = entries.find((e) => e.id === entryId)
  const max = entry ? entry.amount
    : mode === 'use' ? d.stock_amount_aggregated
    : mode === 'open' ? round(d.stock_amount - d.stock_amount_opened)
    : mode === 'move' ? split.find((s) => s.location_id === fromId)?.amount ?? 0
    : Infinity

  const base = startAmount
    ?? (mode === 'use' ? product.quick_consume_amount : mode === 'open' ? product.quick_open_amount : mode === 'count' ? d.stock_amount : mode === 'move' ? 1 : undefined)
  const shownDefault = base === undefined ? 1 : round(Math.min(base, max) / factor)
  const text = typedAmount ?? String(shownDefault)
  const typed = parseNum(text)
  const stock = snap(round(typed * factor), chosen?.amount ?? max)
  const higher = mode === 'count' && stock > d.stock_amount
  const amountOk = mode === 'count' ? typed >= 0 && Math.abs(stock - d.stock_amount) > 0.00005
    : typed > 0 && stock <= max + 0.00005

  const placeId = place ?? product.location_id
  const freezer = locations.get(placeId)?.is_freezer === 1
  const datesOn = flag('STOCK_BEST_BEFORE_DATE_TRACKING')
  const placesOn = flag('STOCK_LOCATION_TRACKING')
  const due = date ?? defaultDueDate(product, freezer, today())
  const storeId = store === undefined ? d.last_shopping_location_id : store
  const price = unitPrice(parseNum(total), stock)
  const destinations = active(locations).filter((l) => l.id !== fromId)
  const to = place ?? (destinations.length === 1 ? destinations[0].id : null)
  const listId = pickedList
    ?? lists.find((l) => l.id === Number(localStorage.getItem('shoppingList')))?.id ?? lists[0]?.id ?? 1

  const quick = mode === 'use' && max > 0 ? [['1', Math.min(1, max / factor)], ['Half', max / factor / 2], ['All', max / factor]] as const : []
  const unitChoices = tare ? [stockUnit] : conv.unitIds(productId, stockUnit)
  const amountStep: Step = {
    title: mode === 'count' ? 'How much is there now?' : 'How much?', info: mode === 'count' ? 'count' : 'amount', ok: amountOk,
    body: <>
      <Stepper label="Amount" value={text} onChange={setAmount} />
      {unitChoices.length > 1
        ? <div className="chips" role="group" aria-label="Unit">{unitChoices.map((id) => <button type="button" className="chip" key={id} aria-pressed={id === unit} onClick={() => setUnit(id)}>{units.get(id)?.name}</button>)}</div>
        : <p className="muted center">{units.get(unit)?.name_plural || units.get(unit)?.name}</p>}
      {unit !== stockUnit && typed > 0 && <p className="muted center">That is {inStockUnit(stock)}</p>}
      {tare && mode !== 'list' && <p className="muted">Enter the content only, without the container.</p>}
      {quick.length > 0 && <div className="chips" role="group" aria-label="Quick amounts">
        {quick.map(([name, n]) => <button type="button" className="chip" key={name} aria-pressed={round(n) === typed} onClick={() => setAmount(String(round(n)))}>{name}</button>)}
      </div>}
      {typed > 0 && stock > max + 0.00005 && <p className="field-error">{max > 0 ? `There is only ${inStockUnit(max)}.` : mode === 'open' ? 'There is nothing unopened.' : 'There is none in stock.'}</p>}
      {mode === 'use' && <Switch checked={spoiled} onChange={setSpoiled} label="Thrown away" hint="It went bad and was not eaten" info="spoiled" />}
    </>,
  }
  const dateStep = (hide: boolean): Step => ({
    title: mode === 'count' ? 'Date for the extra ones' : 'Date on the package', info: 'dueDate', hide: hide || !datesOn, ok: due !== null,
    body: <>
      <DateField label="Date on the package" kind="expiry" value={due} onChange={(v) => setDate(v)} />
      {due === null && <p className="muted">Choose a date to continue.</p>}
    </>,
  })
  const placeStep = (hide: boolean): Step => ({
    title: 'Where will you keep it?', info: 'place', hide: hide || !placesOn,
    body: <>
      <Choice label="Place" value={placeId} onChange={setPlace} options={active(locations).map((l) => ({ value: l.id, label: l.name, hint: l.is_freezer ? 'Freezer' : undefined }))} />
      {datesOn && date === null && due && freezer && <p className="muted">The date will be {due === NEVER ? 'never' : formatDate(due)} because this is a freezer.</p>}
    </>,
  })
  const entryLabel = (e: Entry) => ({
    value: e.id,
    label: inStockUnit(e.amount),
    hint: [datesOn && (e.best_before_date === NEVER ? 'Never expires' : `${formatDate(e.best_before_date)}, ${relative(e.best_before_date)}`),
      placesOn && locations.get(e.location_id)?.name, e.open ? 'opened' : '', e.note].filter(Boolean).join(' · '),
  })
  const choosable = mode === 'open' ? entries.filter((e) => !e.open) : entries
  const tooMuch = !!chosen && stock > chosen.amount + 0.00005
  const whichStep: Step = {
    title: 'Which one?', info: 'whichOne', hide: !!entry || choosable.length < 2, ok: !tooMuch,
    body: <>
      <Choice<number | null> label="Which one" value={entryId} onChange={setEntryId} options={[{ value: null, label: 'Earliest date first', hint: 'Recommended' }, ...choosable.map(entryLabel)]} />
      {tooMuch && <p className="field-error">That one only has {inStockUnit(chosen.amount)}. Choose another or lower the amount.</p>}
    </>,
  }

  const steps: Record<StockMode, Step[]> = {
    add: [amountStep, dateStep(false), placeStep(false), {
      title: 'Price and store', info: 'price', hide: !flag('STOCK_PRICE_TRACKING'), ok: total.trim() === '' || parseNum(total) >= 0,
      body: <>
        <label className="field"><span>Total paid (optional)</span><input inputMode="decimal" value={total} onChange={(e) => setTotal(e.target.value)} autoComplete="off" /></label>
        {price !== undefined && <p className="muted">That is {money(price)} per {units.get(stockUnit)?.name}.</p>}
        <label className="field"><span>Store</span><select value={storeId ?? ''} onChange={(e) => setStore(e.target.value ? Number(e.target.value) : null)}>
          <option value="">No store</option>{active(stores).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select></label>
      </>,
    }],
    use: [amountStep, whichStep],
    open: [amountStep, whichStep],
    move: [amountStep, {
      title: 'Move from', info: 'place', hide: !!entry || split.length < 2,
      body: <Choice label="From" value={fromId} onChange={(v) => { setFrom(v); setPlace(null) }}
        options={split.map((s) => ({ value: s.location_id, label: locations.get(s.location_id)?.name ?? 'Unknown place', hint: inStockUnit(s.amount) }))} />,
    }, {
      title: 'Move to', info: 'place', ok: to !== null && to !== fromId,
      body: destinations.length
        ? <Choice<number | null> label="To" value={to} onChange={setPlace} options={destinations.map((l) => ({ value: l.id, label: l.name, hint: l.is_freezer ? 'Freezer' : undefined }))} />
        : <p>There is no other place yet. Add one under More, Manage.</p>,
    }],
    count: [amountStep, dateStep(!higher), placeStep(!higher)],
    list: [amountStep, {
      title: 'Anything to note?',
      body: <>
        <label className="field"><span>Note (optional)</span><input value={note} onChange={(e) => setNote(e.target.value)} autoComplete="off" /></label>
        {lists.length > 1 && <Choice label="Shopping list" value={listId} onChange={setList} options={lists.map((l) => ({ value: l.id, label: l.name }))} />}
      </>,
    }],
  }

  const save = async () => {
    const path = `/stock/products/${productId}`
    const dated = datesOn ? due : NEVER
    const what = `${unitName(typed)} of ${product.name}`
    const stockEntry = chosen ? { stock_entry_id: chosen.stock_id } : {}
    const booked = (message: string) => (rows: LogRow[]) => ({ text: message, undo: undoStock(rows) })
    const run = async (): Promise<LogRow[]> => {
      switch (mode) {
        case 'add': {
          // A weighed product is booked relative to what is there, so it must not come from a saved copy.
          const inStock = tare ? (await grocy.get<ProductDetails>(path)).stock_amount : d.stock_amount
          return grocy.post(`${path}/add`, {
            amount: addAmount(product, stock, inStock), best_before_date: dated, transaction_type: 'purchase',
            ...(placesOn && { location_id: placeId }),
            ...(flag('STOCK_PRICE_TRACKING') && { price, ...(storeId && { shopping_location_id: storeId }) }),
          })
        }
        case 'use': return grocy.post(`${path}/consume`, consumeBody(product, stock, { spoiled, entry: chosen?.stock_id }))
        case 'open': return grocy.post(`${path}/open`, { amount: stock, allow_subproduct_substitution: true, ...stockEntry })
        case 'move': return grocy.post(`${path}/transfer`, { amount: stock, location_id_from: fromId, location_id_to: to, ...stockEntry })
        case 'count': return grocy.post(`${path}/inventory`, {
          new_amount: countAmount(product, stock), ...(higher && { best_before_date: dated, ...(placesOn && { location_id: placeId }) }),
        })
        case 'list': return grocy.post('/stock/shoppinglist/add-product', { product_id: productId, list_id: listId, product_amount: stock, qu_id: unit, note: note.trim() || null })
      }
    }
    const messages: Record<StockMode, string> = {
      add: `Added ${what}`, use: `${spoiled ? 'Threw away' : 'Used'} ${what}`, open: `Opened ${what}`,
      move: `Moved ${what} to ${locations.get(to ?? 0)?.name}`, count: `${product.name}: now ${unitName(typed)}`, list: `Put ${what} on the list`,
    }
    const ok = await act(run, booked(messages[mode]))
    if (ok) onDone?.()
    return ok
  }

  const have = d.stock_amount_aggregated
  return <Wizard
    title={<span className="wizard-title">{product.name}<small>{titles[mode]} · {have > 0 ? `you have ${num(have)} ${units.get(stockUnit)?.[have === 1 ? 'name' : 'name_plural'] ?? ''}` : 'none in stock'}</small></span>}
    steps={steps[mode]} save={mode === 'use' ? 'Use' : mode === 'open' ? 'Open' : mode === 'move' ? 'Move' : mode === 'add' || mode === 'list' ? 'Add' : 'Save'}
    onSave={save} onClose={onClose} />
}
