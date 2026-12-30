import { useQuery } from '@tanstack/react-query'
import { useRef, useState } from 'react'
import { grocy, where } from '../lib/api.ts'
import { act, active, refresh, useFlag, useG, useMaster } from '../lib/data.ts'
import { matchPlace } from '../lib/places.ts'
import { barcodeVariants } from '../lib/stock.ts'
import type { Conversion } from '../lib/types.ts'
import { Choice, parseNum, Switch } from './base.tsx'
import { Wizard } from './Wizard.tsx'
import '../stock.css'

interface Presets { product_presets_location_id?: string | number; product_presets_qu_id?: string | number; product_presets_default_due_days?: string | number; product_presets_product_group_id?: string | number }

const shelfLife = [
  { value: 0, label: 'Ask every time' }, { value: 3, label: '3 days' }, { value: 7, label: '1 week' }, { value: 30, label: '1 month' },
  { value: 180, label: '6 months' }, { value: 365, label: '1 year' }, { value: -1, label: 'Never expires' },
]

async function externalName(barcode: string): Promise<string | null> {
  for (const code of barcodeVariants(barcode)) {
    const found = await grocy.get<{ name?: string } | null>(`/stock/barcodes/external-lookup/${encodeURIComponent(code)}`).catch(() => null)
    if (found?.name) return found.name
  }
  return null
}

export function NewProductWizard({ name: initial, barcode, onClose, onCreated }: { name?: string; barcode?: string; onClose: () => void; onCreated: (id: number) => void }) {
  const { units, locations } = useMaster()
  const flag = useFlag()
  const presets = useG<Presets>('/user/settings').data
  const lookup = useQuery({ queryKey: ['lookup', barcode], queryFn: () => externalName(barcode!), enabled: !!barcode && !initial, retry: false })
  const [typedName, setName] = useState<string | null>(null)
  const [pickedStock, setStockUnit] = useState<number | null>(null)
  const [split, setSplit] = useState(false)
  const [pickedPurchase, setPurchaseUnit] = useState<number | null>(null)
  const [factor, setFactor] = useState('')
  const [pickedPlace, setPlace] = useState<number | null>(null)
  const [pickedDays, setDays] = useState<number | null>(null)
  const [dueType, setDueType] = useState(1)
  // What already reached Grocy, so that trying again after a failure does not create it twice.
  const saved = useRef<{ id?: number; barcode?: boolean }>({})
  // A place can be added without leaving this step. The typed name stays if saving fails.
  const [addingPlace, setAddingPlace] = useState(false)
  const [newPlace, setNewPlace] = useState('')
  const [newFreezer, setNewFreezer] = useState(false)
  const [placeNote, setPlaceNote] = useState('')
  const placeSaving = useRef(false)
  const closeNewPlace = () => { setAddingPlace(false); setNewPlace(''); setNewFreezer(false); setPlaceNote('') }
  const addPlace = async () => {
    if (placeSaving.current) return
    const typed = newPlace.trim()
    if (!typed) return
    const found = matchPlace(typed, [...locations.values()])
    if (found.kind === 'hidden') return setPlaceNote(`${typed} is hidden. Show it again under Manage, Places, then choose it here.`)
    if (found.kind === 'active') {
      setPlace(found.id)
      return closeNewPlace()
    }
    placeSaving.current = true
    let id = 0
    const ok = await act(async () => {
      id = Number((await grocy.post<{ created_object_id: string }>('/objects/locations', { name: typed, is_freezer: newFreezer ? 1 : 0, active: 1 })).created_object_id)
    }, `Added place ${typed}`)
    placeSaving.current = false
    if (ok) {
      setPlace(id)
      closeNewPlace()
    }
  }

  const unitList = active(units)
  const placeList = active(locations)
  const preset = <T extends { id: number }>(list: T[], id?: string | number) => list.find((x) => x.id === Number(id))?.id ?? list[0]?.id
  const name = typedName ?? initial ?? lookup.data ?? ''
  const stockUnit = pickedStock ?? preset(unitList, presets?.product_presets_qu_id)
  const purchaseUnit = split ? pickedPurchase ?? unitList.find((u) => u.id !== stockUnit)?.id : stockUnit
  const place = pickedPlace ?? preset(placeList, presets?.product_presets_location_id)
  const days = pickedDays ?? Number(presets?.product_presets_default_due_days ?? 0)
  const differs = split && purchaseUnit !== stockUnit
  const ready = !!name.trim() && stockUnit != null && place != null && (!differs || parseNum(factor) > 0)

  const save = async () => {
    const group = Number(presets?.product_presets_product_group_id)
    const body = {
      name: name.trim(), location_id: place, qu_id_stock: stockUnit, qu_id_purchase: purchaseUnit, qu_id_consume: stockUnit, qu_id_price: stockUnit,
      default_best_before_days: days, due_type: days === -1 ? 1 : dueType,
    }
    const ok = await act(async () => {
      const done = saved.current
      if (done.id) await grocy.put(`/objects/products/${done.id}`, body)
      else done.id = Number((await grocy.post<{ created_object_id: string }>('/objects/products', { ...body, ...(group > 0 && { product_group_id: group }) })).created_object_id)
      if (barcode && !done.barcode) {
        await grocy.post('/objects/product_barcodes', { product_id: done.id, barcode })
        done.barcode = true
      }
      if (differs) {
        // Grocy may already have made a 1 to 1 conversion when it created the product.
        const [row] = await grocy.get<(Conversion & { id: number })[]>(`/objects/quantity_unit_conversions${where(`product_id=${done.id}`, `from_qu_id=${purchaseUnit}`, `to_qu_id=${stockUnit}`)}`)
        const conversion = { from_qu_id: purchaseUnit, to_qu_id: stockUnit, factor: parseNum(factor), product_id: done.id }
        if (row) await grocy.put(`/objects/quantity_unit_conversions/${row.id}`, conversion)
        else await grocy.post('/objects/quantity_unit_conversions', conversion)
      }
    }, `Created ${name.trim()}`)
    if (ok) onCreated(saved.current.id!)
    else if (saved.current.id) void refresh()
    return ok
  }

  const unitSelect = (label: string, value: number | undefined, set: (id: number) => void) =>
    <label className="field"><span>{label}</span><select value={value ?? ''} onChange={(e) => set(Number(e.target.value))}>
      {unitList.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
    </select></label>

  return <Wizard title="New product" save="Create" onClose={onClose} onSave={save} steps={[
    { title: 'What is it called?', ok: !!name.trim(), body: <>
      <label className="field"><span>Name</span><input value={name} autoFocus onChange={(e) => setName(e.target.value)} autoComplete="off" /></label>
      {barcode && <p className="muted">Barcode {barcode}{lookup.isFetching ? ': looking up the name…' : ''}</p>}
    </> },
    { title: 'How do you count it?', info: 'units', ok: stockUnit != null && (!differs || parseNum(factor) > 0), body: <>
      {unitSelect('At home I count it in', stockUnit, setStockUnit)}
      <Switch label="I buy it in a different unit" checked={split} onChange={setSplit} />
      {split && <>
        {unitSelect('I buy it by the', purchaseUnit, setPurchaseUnit)}
        {differs && <label className="field"><span>1 {units.get(purchaseUnit!)?.name} contains how many {units.get(stockUnit!)?.name_plural || units.get(stockUnit!)?.name}?</span>
          <input inputMode="decimal" value={factor} onChange={(e) => setFactor(e.target.value)} autoComplete="off" /></label>}
      </>}
    </> },
    // Next waits while the form is open, so a half-typed name is not dropped without a word.
    { title: 'Where do you usually keep it?', info: 'place', ok: place != null && !addingPlace, body: <>
      {placeList.length
        ? <Choice label="Place" value={place} onChange={setPlace} options={placeList.map((l) => ({ value: l.id, label: l.name }))} />
        : <p>You have no places yet.</p>}
      {addingPlace
        ? <div className="stack">
          <div className="field"><label htmlFor="new-place-name">Name of the place</label>
            <input id="new-place-name" value={newPlace} autoFocus autoComplete="off" onChange={(e) => { setNewPlace(e.target.value); setPlaceNote('') }}
              // Enter adds the place. Without this the wizard's form would take it as Next.
              onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); void addPlace() } }} /></div>
          <Switch checked={newFreezer} onChange={setNewFreezer} label="This is a freezer" info="place" />
          {placeNote && <p className="form-error" role="alert">{placeNote}</p>}
          <button type="button" className="btn primary wide" onClick={() => void addPlace()} disabled={!newPlace.trim()}>Add place</button>
          <button type="button" className="btn wide" onClick={closeNewPlace}>Cancel</button>
        </div>
        : <button type="button" className="btn wide" onClick={() => setAddingPlace(true)}>New place</button>}
    </> },
    { title: 'How long does it usually last?', info: 'defaultDays', ok: ready, body:
      <Choice label="Usual shelf life" value={days} onChange={setDays}
        options={shelfLife.some((o) => o.value === days) ? shelfLife : [...shelfLife, { value: days, label: `${days} days` }]} /> },
    { title: 'What kind of date is on it?', info: 'dueType', hide: days === -1 || !flag('STOCK_BEST_BEFORE_DATE_TRACKING'), body:
      <Choice label="Kind of date" value={dueType} onChange={setDueType} options={[
        { value: 1, label: 'Best before', hint: 'About quality. Often still fine after it.' },
        { value: 2, label: 'Expiration date', hint: 'About safety. Do not eat it after it.' },
      ]} /> },
  ]} />
}
