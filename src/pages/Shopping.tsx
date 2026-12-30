import { Check, Circle, EllipsisVertical, Pencil, Search, Trash2 } from 'lucide-react'
import { useRef, useState } from 'react'
import { grocy } from '../lib/api.ts'
import { act, num, qty, refresh, useConversions, useMaster, useObjects, useTick } from '../lib/data.ts'
import { pickList } from '../lib/shopping.ts'
import { round } from '../lib/stock.ts'
import type { Named, ShoppingItem } from '../lib/types.ts'
import { Confirm, Empty, Loaded, Page, parseNum, Sheet, Stepper } from '../ui/base.tsx'
import { ProductSearch } from '../ui/pickers.tsx'
import { fetchFactor, StockWizard } from '../ui/StockWizard.tsx'
import { toast } from '../ui/toast.ts'
import { Wizard } from '../ui/Wizard.tsx'
import '../stock.css'

type Menu = 'menu' | 'clear' | 'new' | 'rename' | 'delete' | null

export default function Shopping() {
  const lists = useObjects<Named>('shopping_lists')
  const items = useObjects<ShoppingItem>('shopping_list')
  const { products, units, groups } = useMaster()
  const conv = useConversions(items.data?.flatMap((i) => i.product_id ?? []) ?? [])
  const tick = useTick()
  const [picked, setPicked] = useState(() => Number(localStorage.getItem('shoppingList')) || 1)
  const [adding, setAdding] = useState(false)
  const [addCount, setAddCount] = useState(0)
  const [editing, setEditing] = useState<ShoppingItem | null>(null)
  const [menu, setMenu] = useState<Menu>(null)
  const [queue, setQueue] = useState<ShoppingItem[]>([])
  const [askNotes, setAskNotes] = useState<ShoppingItem[] | null>(null)
  const stored = useRef(false)

  const listId = pickList(lists.data, picked)
  const list = lists.data?.find((l) => l.id === listId)
  const choose = (id: number) => { localStorage.setItem('shoppingList', String(id)); setPicked(id) }
  const mine = items.data?.filter((i) => i.shopping_list_id === listId) ?? []
  const ticked = mine.filter((i) => i.done)

  const describe = (i: ShoppingItem) => {
    const p = products.get(i.product_id ?? 0)
    if (!p) return { name: i.note || 'Item', detail: i.amount !== 1 ? num(i.amount) : '', unit: undefined, shown: i.amount, group: 'Other' }
    const quId = i.qu_id && conv.factor(p.id, p.qu_id_stock, i.qu_id) !== null ? i.qu_id : p.qu_id_stock
    const shown = round(i.amount * (conv.factor(p.id, p.qu_id_stock, quId) ?? 1))
    return { name: p.name, detail: [qty(shown, units.get(quId)), i.note].filter(Boolean).join(' · '), unit: quId, shown, group: groups.get(p.product_group_id ?? 0)?.name ?? 'Other' }
  }

  const addProduct = async (productId: number) => {
    const p = products.get(productId)!
    setAddCount((n) => n + 1)
    await act(async () => {
      const factor = await fetchFactor(p.id, p.qu_id_purchase, p.qu_id_stock)
      return grocy.post('/stock/shoppinglist/add-product', { product_id: p.id, list_id: listId, product_amount: factor ?? 1, qu_id: factor ? p.qu_id_purchase : p.qu_id_stock })
    }, `Added ${p.name}`)
  }
  const addText = async (note: string) => {
    setAddCount((n) => n + 1)
    await act(() => grocy.post('/objects/shopping_list', { note, shopping_list_id: listId, amount: 1 }), `Added ${note}`)
  }
  const remove = (i: ShoppingItem) => act(() => grocy.del(`/objects/shopping_list/${i.id}`), () => ({
    text: `Removed ${describe(i).name}`,
    undo: () => grocy.post('/objects/shopping_list', { product_id: i.product_id, note: i.note, amount: i.amount, shopping_list_id: i.shopping_list_id, done: i.done, qu_id: i.qu_id }),
  }))
  const bulk = (path: string, message: string, extra: object = {}) => {
    setMenu(null)
    void act(() => grocy.post(`/stock/shoppinglist/${path}`, { list_id: listId, ...extra }), message)
  }

  const notes = () => ticked.filter((i) => !i.product_id || !products.has(i.product_id))
  const putAway = () => {
    const goods = ticked.filter((i) => i.product_id && products.has(i.product_id))
    if (goods.length) setQueue(goods)
    else setAskNotes(notes())
  }
  const next = () => {
    const rest = stored.current ? queue.slice(1) : []
    const finished = stored.current && !rest.length
    stored.current = false
    setQueue(rest)
    if (finished && notes().length) setAskNotes(notes())
  }
  const current = queue[0]
  const storedOne = () => {
    stored.current = true
    void grocy.del(`/objects/shopping_list/${current.id}`).then(refresh, () => toast('It is in your stock, but could not be taken off the list.', { error: true }))
  }

  const row = (i: ShoppingItem) => {
    const d = describe(i)
    return <li className={`row shop-row ${i.done ? 'ticked' : ''}`} key={i.id}>
      <button type="button" className="row-tap" role="checkbox" aria-checked={!!i.done} onClick={() => tick.mutate({ id: i.id, done: i.done ? 0 : 1 })}>
        <span className="tick" aria-hidden>{i.done ? <Check /> : <Circle />}</span>
        <span className="row-main"><b>{d.name}</b>{d.detail && <small>{d.detail}</small>}</span>
      </button>
      <button type="button" className="row-act" aria-label={`Change ${d.name}`} onClick={() => setEditing(i)}><Pencil size={18} /></button>
      <button type="button" className="row-act" aria-label={`Remove ${d.name}`} onClick={() => remove(i)}><Trash2 size={18} /></button>
    </li>
  }

  return <Page title="Shopping" info="shopping" action={<button type="button" className="icon-btn" aria-label="List options" onClick={() => setMenu('menu')}><EllipsisVertical /></button>}>
    {(lists.data?.length ?? 0) > 1 && <div className="chips" role="group" aria-label="Shopping list">
      {lists.data!.map((l) => <button type="button" className="chip" key={l.id} aria-pressed={l.id === listId} onClick={() => choose(l.id)}>{l.name}</button>)}
    </div>}
    <button type="button" className="add-bar" onClick={() => setAdding(true)}><Search size={20} /> Add an item…</button>
    <Loaded q={items}>{() => {
      const sections = new Map<string, ShoppingItem[]>()
      const sorted = mine.filter((i) => !i.done).map((i) => ({ i, ...describe(i) }))
        .sort((a, b) => Number(a.group === 'Other') - Number(b.group === 'Other') || a.group.localeCompare(b.group) || a.name.localeCompare(b.name))
      for (const { i, group } of sorted) sections.set(group, [...sections.get(group) ?? [], i])
      if (!mine.length) return <Empty action={<button type="button" className="btn primary" onClick={() => setAdding(true)}>Add an item</button>}>This list is empty.</Empty>
      return <>
        {[...sections].map(([group, rows]) => <section className="section" key={group}>
          <header><h2>{group}</h2></header>
          <ul className="rows">{rows.map(row)}</ul>
        </section>)}
        {!sorted.length && <p className="muted center">Everything is ticked.</p>}
        {ticked.length > 0 && <>
          <details className="done-group"><summary>Done ({ticked.length})</summary><ul className="rows">{ticked.map(row)}</ul></details>
          <button type="button" className="btn primary wide" onClick={putAway}>Put away {ticked.length} ticked</button>
        </>}
      </>
    }}</Loaded>

    {adding && <Sheet title={`Add to ${list?.name ?? 'the list'}`} size="tall" onClose={() => setAdding(false)} footer={<button type="button" className="btn primary" onClick={() => setAdding(false)}>Done</button>}>
      <ProductSearch key={addCount} onPick={addProduct} onText={addText} textLabel="Add" />
    </Sheet>}
    {editing && <EditItem item={editing} start={describe(editing)} onClose={() => setEditing(null)} />}
    {current && <StockWizard key={current.id} mode="add" productId={current.product_id!} amount={current.amount} quId={current.qu_id ?? undefined} onDone={storedOne} onClose={next} />}
    {askNotes && askNotes.length > 0 && <Confirm title="Remove ticked notes?" yes="Remove"
      text={`${askNotes.map((i) => i.note).join(', ')}: these are not products, so they are only taken off the list.`} onClose={() => setAskNotes(null)}
      onYes={() => act(async () => { for (const i of askNotes) await grocy.del(`/objects/shopping_list/${i.id}`) }, 'Removed')} />}

    {menu === 'menu' && <Sheet title={list?.name ?? 'Shopping list'} info="shopping" onClose={() => setMenu(null)}>
      <div className="sheet-options">
        <button type="button" className="btn wide" onClick={() => bulk('add-missing-products', 'Added what is running low')}>Add what is running low</button>
        <button type="button" className="btn wide" onClick={() => bulk('add-overdue-products', 'Added what is past its date')}>Add what is past its best-before date</button>
        <button type="button" className="btn wide" onClick={() => bulk('add-expired-products', 'Added what has expired')}>Add what has expired</button>
        <button type="button" className="btn wide" disabled={!ticked.length} onClick={() => bulk('clear', 'Removed ticked items', { done_only: true })}>Clear ticked items</button>
        <button type="button" className="btn wide danger-quiet" disabled={!mine.length} onClick={() => setMenu('clear')}>Clear the whole list</button>
        <button type="button" className="btn wide" onClick={() => setMenu('new')}>New list</button>
        <button type="button" className="btn wide" onClick={() => setMenu('rename')}>Rename this list</button>
        {listId !== 1 && <button type="button" className="btn wide danger-quiet" onClick={() => setMenu('delete')}>Delete this list</button>}
      </div>
    </Sheet>}
    {menu === 'clear' && <Confirm title="Clear the whole list?" text="Every item on this list is removed, ticked or not." yes="Clear list" onClose={() => setMenu(null)}
      onYes={() => act(() => grocy.post('/stock/shoppinglist/clear', { list_id: listId }), 'List cleared')} />}
    {menu === 'delete' && <Confirm title="Delete this list?" text={`“${list?.name}” and everything on it will be removed.`} yes="Delete list" onClose={() => setMenu(null)}
      onYes={async () => { if (await act(() => grocy.del(`/objects/shopping_lists/${listId}`), 'List deleted')) choose(1) }} />}
    {(menu === 'new' || menu === 'rename') && <NameSheet title={menu === 'new' ? 'New list' : 'Rename list'} initial={menu === 'new' ? '' : list?.name ?? ''} onClose={() => setMenu(null)}
      onSave={(name) => act(async () => {
        if (menu === 'rename') await grocy.put(`/objects/shopping_lists/${listId}`, { name })
        else choose(Number((await grocy.post<{ created_object_id: string }>('/objects/shopping_lists', { name })).created_object_id))
      }, 'Saved')} />}
  </Page>
}

function NameSheet({ title, initial, onSave, onClose }: { title: string; initial: string; onSave: (name: string) => Promise<boolean>; onClose: () => void }) {
  const [name, setName] = useState(initial)
  return <Sheet title={title} onClose={onClose} footer={<button type="submit" form="list-name" className="btn primary" disabled={!name.trim()}>Save</button>}>
    <form id="list-name" onSubmit={async (e) => { e.preventDefault(); if (name.trim() && await onSave(name.trim())) onClose() }}>
      <label className="field"><span>Name</span><input value={name} autoFocus onChange={(e) => setName(e.target.value)} autoComplete="off" /></label>
    </form>
  </Sheet>
}

function EditItem({ item, start, onClose }: { item: ShoppingItem; start: { name: string; unit: number | undefined; shown: number }; onClose: () => void }) {
  const { products, units } = useMaster()
  const product = products.get(item.product_id ?? 0)
  const conv = useConversions(product ? [product.id] : [])
  const [amount, setAmount] = useState(String(start.shown))
  const [quId, setQuId] = useState(start.unit)
  const [note, setNote] = useState(item.note ?? '')
  const factor = product && quId ? conv.factor(product.id, quId, product.qu_id_stock) ?? 1 : 1
  const choices = product ? conv.unitIds(product.id, product.qu_id_stock) : []

  const save = () => act(() => grocy.put(`/objects/shopping_list/${item.id}`, {
    amount: round(parseNum(amount) * factor), note: note.trim() || null, ...(product && { qu_id: quId }),
  }), 'Saved')

  return <Wizard title={start.name} onClose={onClose} onSave={save} steps={[
    { title: 'How much?', info: 'amount', ok: parseNum(amount) > 0, body: <>
      <Stepper label="Amount" value={amount} onChange={setAmount} />
      {choices.length > 1
        ? <div className="chips" role="group" aria-label="Unit">{choices.map((id) => <button type="button" className="chip" key={id} aria-pressed={id === quId} onClick={() => setQuId(id)}>{units.get(id)?.name}</button>)}</div>
        : product && <p className="muted center">{units.get(product.qu_id_stock)?.name}</p>}
    </> },
    { title: product ? 'Note' : 'What is it?', ok: !!product || !!note.trim(), body:
      <label className="field"><span>{product ? 'Note (optional)' : 'Item'}</span><input value={note} onChange={(e) => setNote(e.target.value)} autoComplete="off" /></label> },
  ]} />
}
