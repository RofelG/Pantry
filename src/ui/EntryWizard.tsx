import { useState } from 'react'
import { grocy } from '../lib/api.ts'
import { act, active, undoStock, useFlag, useMaster } from '../lib/data.ts'
import type { Entry, LogRow, Product } from '../lib/types.ts'
import { Choice, parseNum, Stepper } from './base.tsx'
import { DateField } from './DatePicker.tsx'
import { Wizard } from './Wizard.tsx'
import '../stock.css'

/** Corrects one stock entry. Grocy replaces the whole entry, so every field is sent back. */
export function EntryWizard({ entry, product, onClose }: { entry: Entry; product: Product; onClose: () => void }) {
  const { units, locations, stores } = useMaster()
  const flag = useFlag()
  const [amount, setAmount] = useState(String(entry.amount))
  const [date, setDate] = useState(entry.best_before_date)
  const [place, setPlace] = useState(entry.location_id)
  const [price, setPrice] = useState(entry.price == null ? '' : String(entry.price))
  const [store, setStore] = useState(entry.shopping_location_id)
  const [note, setNote] = useState(entry.note ?? '')
  const unit = units.get(product.qu_id_stock)
  const priceOn = flag('STOCK_PRICE_TRACKING')

  const save = () => act(
    () => grocy.put<LogRow[]>(`/stock/entry/${entry.id}`, {
      amount: parseNum(amount), best_before_date: date, price: price.trim() === '' ? null : parseNum(price), open: !!entry.open,
      location_id: place, shopping_location_id: store, purchased_date: entry.purchased_date, note: note.trim() || null,
    }),
    (rows) => ({ text: 'Saved', undo: undoStock(rows) }),
  )

  return <Wizard title={<span className="wizard-title">{product.name}<small>Fix details</small></span>} onClose={onClose} onSave={save} steps={[
    { title: 'How much is in this one?', info: 'amount', ok: parseNum(amount) > 0, body: <>
      <Stepper label="Amount" value={amount} onChange={setAmount} />
      <p className="muted center">{unit?.name_plural || unit?.name}</p>
    </> },
    { title: 'Date on the package', info: 'dueDate', hide: !flag('STOCK_BEST_BEFORE_DATE_TRACKING'), body: <DateField label="Date on the package" kind="expiry" value={date} onChange={(v) => v && setDate(v)} /> },
    { title: 'Where is it?', info: 'place', hide: !flag('STOCK_LOCATION_TRACKING'), body: <Choice label="Place" value={place} onChange={setPlace} options={active(locations).map((l) => ({ value: l.id, label: l.name }))} /> },
    { title: priceOn ? 'Price, store and note' : 'Note', info: priceOn ? 'price' : undefined, ok: price.trim() === '' || parseNum(price) >= 0, body: <>
      {priceOn && <>
        <label className="field"><span>Price per {unit?.name ?? 'unit'}</span><input inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} autoComplete="off" /></label>
        <label className="field"><span>Store</span><select value={store ?? ''} onChange={(e) => setStore(e.target.value ? Number(e.target.value) : null)}>
          <option value="">No store</option>{active(stores).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select></label>
      </>}
      <label className="field"><span>Note</span><input value={note} onChange={(e) => setNote(e.target.value)} autoComplete="off" /></label>
    </> },
  ]} />
}
