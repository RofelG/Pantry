import { CircleCheck, ListPlus } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router'
import { grocy, where } from '../lib/api.ts'
import { act, num, qty, useFlag, useG, useMaster, useShoppingListId, useSoonDays } from '../lib/data.ts'
import { daysUntil, formatDay, NEVER, nowStamp, relative, today } from '../lib/dates.ts'
import { tone, urgencyScore } from '../lib/urgency.ts'
import type { BatteryRow, ChoreRow, Meal, Recipe, StockRow, Task, Volatile } from '../lib/types.ts'
import { Loaded, Page, Section, Stamp, Thumb } from '../ui/base.tsx'
import { StockWizard } from '../ui/StockWizard.tsx'

const isDue = (d: string | null | undefined) => !!d && d.slice(0, 10) <= today()

function toUseFirst(v: Volatile | undefined): StockRow[] {
  if (!v) return []
  const rows = new Map([...v.overdue_products, ...v.expired_products, ...v.due_products].map((r) => [r.product_id, r]))
  const score = (r: StockRow) => urgencyScore({
    daysLeft: daysUntil(r.best_before_date ?? NEVER), isSafetyDate: Number(r.product.due_type) === 2,
    opened: Number(r.amount_opened), amount: Number(r.amount),
  })
  return [...rows.values()].sort((a, b) => score(b) - score(a))
}

function DoneButton({ label, run }: { label: string; run: () => Promise<unknown> }) {
  const [busy, setBusy] = useState(false)
  return <button className="row-act" disabled={busy} aria-label={`Mark ${label} as done`}
    onClick={async () => { setBusy(true); await run(); setBusy(false) }}>Done</button>
}

export default function Home() {
  const flag = useFlag()
  const listId = useShoppingListId()
  const soon = useSoonDays()
  const { products, units } = useMaster()
  const volatile = useG<Volatile>(`/stock/volatile?due_soon_days=${soon}`)
  const chores = useG<ChoreRow[]>(flag('CHORES') ? '/chores' : null)
  const tasks = useG<Task[]>(flag('TASKS') ? '/tasks' : null)
  const batteries = useG<BatteryRow[]>(flag('BATTERIES') ? '/batteries' : null)
  const meals = useG<Meal[]>(flag('RECIPES_MEALPLAN') ? `/objects/meal_plan${where(`day=${today()}`)}` : null)
  const recipes = useG<Recipe[]>(meals.data?.some((m) => m.type === 'recipe') ? '/objects/recipes' : null)
  const [using, setUsing] = useState<number | null>(null)

  const use = toUseFirst(volatile.data)
  const low = volatile.data?.missing_products ?? []
  const dueChores = chores.data?.filter((c) => isDue(c.next_estimated_execution_time)) ?? []
  const dueTasks = tasks.data?.filter((t) => !Number(t.done) && isDue(t.due_date)) ?? []
  const dueBatteries = batteries.data?.filter((b) => isDue(b.next_estimated_charge_time)) ?? []
  const todaysMeals = meals.data ?? []

  const extras = [chores, tasks, batteries, meals]
  const failed = extras.filter((q) => q.error && q.data === undefined)
  const waiting = extras.some((q) => q.isLoading)
  const calm = !failed.length && !waiting && !use.length && !low.length && !dueChores.length && !dueTasks.length && !dueBatteries.length && !todaysMeals.length

  const mealName = (m: Meal) => m.type === 'recipe' ? recipes.data?.find((r) => r.id === m.recipe_id)?.name ?? 'Recipe'
    : m.type === 'product' ? products.get(m.product_id ?? 0)?.name ?? 'Product' : m.note ?? 'Note'

  return <Page title="Home" info="home">
    <p className="dateline">{formatDay(today())}</p>
    <Loaded q={volatile}>{() => <>
      {use.length > 0 && <Section title="Use first" info="useFirst">
        <ul className="rows">{use.map((r) => <li key={r.product_id} className="row">
          <Link className="row-tap" to={`/stock/${r.product_id}`}>
            <Stamp date={r.best_before_date} tone={tone(r.best_before_date, Number(r.product.due_type) === 2 ? 2 : 1, soon)} />
            <span className="row-main"><b>{r.product.name}</b><small>{qty(Number(r.amount_aggregated || r.amount), units.get(r.product.qu_id_stock))}</small></span>
          </Link>
          <button className="row-act" aria-label={`Use ${r.product.name}`} onClick={() => setUsing(r.product_id)}>Use</button>
        </li>)}</ul>
      </Section>}
      {low.length > 0 && <Section title="Running low" info="low">
        <ul className="rows">{low.map((m) => <li key={m.id}><Link className="row" to={`/stock/${m.id}`}>
          <Thumb file={m.product.picture_file_name} name={m.name} />
          <span className="row-main"><b>{m.name}</b><small>{units.get(m.product.qu_id_stock) ? qty(Number(m.amount_missing), units.get(m.product.qu_id_stock)) : num(Number(m.amount_missing))} missing</small></span>
        </Link></li>)}</ul>
        {flag('SHOPPINGLIST') && <button className="btn wide" onClick={() => act(() => grocy.post('/stock/shoppinglist/add-missing-products', { list_id: listId }), 'Added to the shopping list')}>
          <ListPlus size={20} /> Add all to shopping list
        </button>}
      </Section>}
    </>}</Loaded>

    {dueChores.length > 0 && <Section title="Chores due" info="chores">
      <ul className="rows">{dueChores.map((c) => <li key={c.chore_id} className="row">
        <Link className="row-tap" to="/chores"><span className="row-main"><b>{c.chore_name}</b><small>Due {relative(c.next_estimated_execution_time!.slice(0, 10)).toLowerCase()}</small></span></Link>
        <DoneButton label={c.chore_name} run={() => act(() => grocy.post<{ id: number }>(`/chores/${c.chore_id}/execute`, { tracked_time: nowStamp() }),
          (row) => ({ text: `${c.chore_name} done`, undo: () => grocy.post(`/chores/executions/${row.id}/undo`) }))} />
      </li>)}</ul>
    </Section>}
    {dueTasks.length > 0 && <Section title="Tasks due" info="tasks">
      <ul className="rows">{dueTasks.map((t) => <li key={t.id} className="row">
        <Link className="row-tap" to="/tasks"><span className="row-main"><b>{t.name}</b><small>Due {relative(t.due_date!.slice(0, 10)).toLowerCase()}</small></span></Link>
        <DoneButton label={t.name} run={() => act(() => grocy.post(`/tasks/${t.id}/complete`, { done_time: nowStamp() }),
          () => ({ text: `${t.name} done`, undo: () => grocy.post(`/tasks/${t.id}/undo`) }))} />
      </li>)}</ul>
    </Section>}
    {dueBatteries.length > 0 && <Section title="Batteries to charge" info="batteries">
      <ul className="rows">{dueBatteries.map((b) => <li key={b.battery_id}><Link className="row" to="/batteries">
        <span className="row-main"><b>{b.battery.name}</b><small>Due {relative(b.next_estimated_charge_time!.slice(0, 10)).toLowerCase()}</small></span>
      </Link></li>)}</ul>
    </Section>}
    {todaysMeals.length > 0 && <Section title="Today’s meals" info="mealplan">
      <ul className="rows">{todaysMeals.map((m) => <li key={m.id}><Link className="row" to="/mealplan">
        <span className="row-main"><b>{mealName(m)}</b></span>
        {Number(m.done) === 1 && <span className="badge ok">Done</span>}
      </Link></li>)}</ul>
    </Section>}

    {failed.length > 0 && <div className="empty"><p>Some things could not be loaded.</p>
      <button className="btn" onClick={() => failed.forEach((q) => void q.refetch())}>Try again</button></div>}
    {calm && volatile.data && <div className="empty calm"><CircleCheck size={48} /><p>Nothing needs your attention today.</p>
      <Link className="btn" to="/stock">See your stock</Link></div>}
    {using !== null && <StockWizard mode="use" productId={using} onClose={() => setUsing(null)} />}
  </Page>
}
