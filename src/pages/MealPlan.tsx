import { ChevronLeft, ChevronRight, Plus, ShoppingCart } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router'
import { grocy, where } from '../lib/api.ts'
import { addDays, formatDate, formatDay, startOfWeek, today } from '../lib/dates.ts'
import { act, qty, undoStock, useConversions, useMaster, useObjects } from '../lib/data.ts'
import { mealNeeds, type MealNeedsInput } from '../lib/mealNeeds.ts'
import type { LogRow, Meal, Recipe, RecipePos, Section, ShoppingItem, StockRow } from '../lib/types.ts'
import { Confirm, Loaded, Page, Sheet } from '../ui/base.tsx'
import { DateField } from '../ui/DatePicker.tsx'
import { MealWizard } from '../ui/MealWizard.tsx'
import '../household.css'

/** Grocy keeps a hidden recipe holding the scaled ingredients of each planned recipe meal. */
async function shadowOf(meal: Meal) {
  const [r] = await grocy.get<Recipe[]>(`/objects/recipes${where('type=mealplan-shadow', `name=${meal.day}#${meal.id}`)}`)
  if (!r) throw new Error('Grocy has no ingredient list for this meal. Cook it from the recipe instead.')
  return r
}

/** Adds what the meals need beyond stock and shopping lists. Resolves to the number of products added. */
async function addNeeds(meals: Meal[], stockUnit: (productId: number) => number | undefined) {
  const rows: MealNeedsInput['rows'] = []
  for (const m of meals.filter((x) => x.type === 'recipe')) {
    const shadow = await shadowOf(m)
    rows.push(...await grocy.get<MealNeedsInput['rows']>(`/objects/recipes_pos_resolved${where(`recipe_id=${shadow.id}`)}`))
  }
  const ids = [...new Set(rows.map((r) => r.recipe_pos_id))]
  const positions = ids.length ? await grocy.get<RecipePos[]>(`/objects/recipes_pos${where(`id§^(${ids.join('|')})$`)}`) : []
  const [stock, list] = await Promise.all([grocy.get<StockRow[]>('/stock'), grocy.get<ShoppingItem[]>('/objects/shopping_list')])
  const needs = mealNeeds({
    rows,
    unchecked: new Set(positions.filter((p) => p.not_check_stock_fulfillment).map((p) => p.id)),
    products: meals.filter((m) => m.type === 'product').map((m) => ({ productId: m.product_id!, amount: m.product_amount })),
    stock: new Map(stock.map((s) => [s.product_id, s.amount_aggregated])),
    list,
  })
  for (const n of needs) {
    await grocy.post('/stock/shoppinglist/add-product', { product_id: n.productId, product_amount: n.amount, qu_id: stockUnit(n.productId) })
  }
  return needs.length
}

const copyOf = ({ day, type, recipe_id, recipe_servings, note, product_id, product_amount, product_qu_id, section_id, done }: Meal) =>
  ({ day, type, recipe_id, recipe_servings, note, product_id, product_amount, product_qu_id, section_id, done })

export default function MealPlan() {
  const [start, setStart] = useState(() => startOfWeek(today()))
  const days = Array.from({ length: 7 }, (_, i) => addDays(start, i))
  const meals = useObjects<Meal>('meal_plan', `day>=${start}`, `day<=${days[6]}`)
  const recipes = useObjects<Recipe>('recipes', 'type=normal').data
  const sections = useObjects<Section>('meal_plan_sections').data
  const { products, units } = useMaster()
  const conversions = useConversions(meals.data?.flatMap((m) => m.product_id ?? []) ?? [])
  const [adding, setAdding] = useState<string>()
  const [openId, setOpenId] = useState<number>()
  const [shopping, setShopping] = useState(false)
  const meal = meals.data?.find((m) => m.id === openId)

  const title = (m: Meal) => m.type === 'recipe' ? recipes?.find((r) => r.id === m.recipe_id)?.name ?? 'Recipe'
    : m.type === 'product' ? products.get(m.product_id!)?.name ?? 'Product' : m.note ?? 'Note'
  const detail = (m: Meal) => {
    if (m.type === 'recipe') return `${m.recipe_servings} ${m.recipe_servings === 1 ? 'serving' : 'servings'}`
    if (m.type !== 'product') return ''
    const stock = products.get(m.product_id!)?.qu_id_stock ?? 0
    const f = m.product_qu_id ? conversions.factor(m.product_id!, stock, m.product_qu_id) : null
    return qty(m.product_amount * (f ?? 1), units.get(f ? m.product_qu_id! : stock))
  }
  const sectionOf = (m: Meal) => sections?.find((s) => s.id === m.section_id)
  const order = (m: Meal) => (m.section_id > 0 ? sectionOf(m)?.sort_number ?? 999 : 1000)

  const toShop = (meals.data ?? []).filter((m) => m.type !== 'note' && !m.done && m.day >= today())
  const shop = () => act(() => addNeeds(toShop, (id) => products.get(id)?.qu_id_stock),
    (added) => ({ text: added ? 'Missing items added to the shopping list' : 'Everything is already in stock or on the list' }))

  return <Page title="Meal plan" info="mealplan" back="/more">
    <div className="week-nav">
      <button className="icon-btn" aria-label="Previous week" onClick={() => setStart(addDays(start, -7))}><ChevronLeft /></button>
      <strong>{formatDate(start)} to {formatDate(days[6])}</strong>
      <button className="icon-btn" aria-label="Next week" onClick={() => setStart(addDays(start, 7))}><ChevronRight /></button>
    </div>
    <div className="edit-bar">
      <button className="btn" disabled={start === startOfWeek(today())} onClick={() => setStart(startOfWeek(today()))}>This week</button>
      <button className="btn" disabled={shopping || !toShop.length}
        onClick={async () => { setShopping(true); await shop(); setShopping(false) }}><ShoppingCart size={18} /> Shop for this week</button>
    </div>
    <Loaded q={meals}>{(all) => <>{days.map((day) => {
      const list = all.filter((m) => m.day === day).sort((a, b) => order(a) - order(b))
      return <section key={day} className={`card day-card ${day === today() ? 'is-today' : ''}`}>
        <header><h2>{formatDay(day)}</h2>{day === today() && <span className="badge">Today</span>}<span className="grow" />
          <button className="icon-btn" aria-label={`Add a meal on ${formatDay(day)}`} onClick={() => setAdding(day)}><Plus /></button></header>
        {!list.length && <p className="muted">Nothing planned</p>}
        {!!list.length && <ul className="rows">{list.map((m, i) => <li key={m.id} className="meal">
          {m.section_id > 0 && m.section_id !== list[i - 1]?.section_id && <h3 className="group-title">{sectionOf(m)?.name}</h3>}
          <button className={`row ${m.done ? 'is-done' : ''}`} onClick={() => setOpenId(m.id)}>
            <span className="row-main"><b>{title(m)}</b><small>{detail(m)}</small></span>
            {!!m.done && <span className="badge ok">Done</span>}
          </button>
        </li>)}</ul>}
      </section>
    })}</>}</Loaded>
    {adding && <MealWizard day={adding} onClose={() => setAdding(undefined)} />}
    {meal && <MealSheet meal={meal} title={title(meal)} detail={detail(meal)} onClose={() => setOpenId(undefined)} />}
  </Page>
}

function MealSheet({ meal, title, detail, onClose }: { meal: Meal; title: string; detail: string; onClose: () => void }) {
  const [asking, setAsking] = useState(false)
  const url = `/objects/meal_plan/${meal.id}`
  const setDone = (done: 0 | 1) => grocy.put(url, { done })

  const cook = async () => {
    const ok = await act(async () => {
      let rows: LogRow[] | undefined
      if (meal.type === 'recipe') {
        await grocy.post(`/recipes/${(await shadowOf(meal)).id}/consume`)
      } else {
        rows = await grocy.post<LogRow[]>(`/stock/products/${meal.product_id}/consume`, { amount: meal.product_amount, transaction_type: 'consume' })
      }
      await setDone(1)
      return rows
    }, (rows) => {
      const undo = rows && undoStock(rows)
      return { text: 'Stock updated and marked done', undo: undo && (async () => { await undo(); await setDone(0) }) }
    })
    if (ok) onClose()
  }

  // Grocy leaves the old day's ingredients behind when a meal's date is edited, so a move is a new meal plus a removal.
  const move = async (day: string) => {
    if (await act(async () => {
      await grocy.post('/objects/meal_plan', { ...copyOf(meal), day })
      await grocy.del(url)
    }, `Moved to ${formatDate(day)}`)) onClose()
  }

  return <Sheet title={title} onClose={onClose}>
    <p className="muted">{[formatDay(meal.day), detail].filter(Boolean).join(' · ')}</p>
    <div className="stack">
      {meal.type === 'recipe' && <Link className="btn wide" to={`/recipes/${meal.recipe_id}`}>Open recipe</Link>}
      {meal.type !== 'note' && !meal.done && <button className="btn primary wide" onClick={() => setAsking(true)}>{meal.type === 'recipe' ? 'Cook' : 'Use it now'}</button>}
      <button className="btn wide" onClick={async () => { if (await act(() => setDone(meal.done ? 0 : 1), meal.done ? 'Marked not done' : 'Marked done')) onClose() }}>
        {meal.done ? 'Mark not done' : 'Mark done'}</button>
      <div className="field"><span>Move to another day</span><DateField label="Move to" value={meal.day} onChange={(d) => { if (d && d !== meal.day) void move(d) }} /></div>
      <button className="btn danger-quiet wide" onClick={async () => {
        if (await act(() => grocy.del(url), () => ({ text: 'Removed from the meal plan', undo: () => grocy.post('/objects/meal_plan', copyOf(meal)) }))) onClose()
      }}>Remove</button>
    </div>
    {asking && <Confirm title={meal.type === 'recipe' ? `Cook ${title}?` : `Use ${title}?`} yes={meal.type === 'recipe' ? 'Cook' : 'Use it'} onClose={() => setAsking(false)}
      text={`${detail} will be removed from your stock and the meal marked done.`} onYes={cook} />}
  </Sheet>
}
