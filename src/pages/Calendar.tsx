import { ChevronLeft, ChevronRight } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router'
import { addDays, addMonths, firstWeekday, formatDate, formatDay, formatMonth, isNever, monthGrid, today } from '../lib/dates.ts'
import { useG, useMaster, useObjects, useSoonDays } from '../lib/data.ts'
import type { BatteryRow, ChoreRow, Meal, Recipe, StockRow, Task } from '../lib/types.ts'
import { tone } from '../lib/urgency.ts'
import { Empty, Loaded, Page } from '../ui/base.tsx'
import '../household.css'

const kinds = { food: 'Food', meal: 'Meals', chore: 'Chores', task: 'Tasks', battery: 'Batteries' } as const
type Kind = keyof typeof kinds
interface Event { key: string; kind: Kind; date: string; title: string; to: string; badge?: string }

export default function Calendar() {
  const now = today()
  const end = addDays(now, 30)
  const stock = useG<StockRow[]>('/stock')
  const meals = useObjects<Meal>('meal_plan', `day>=${now}`, `day<=${end}`).data
  const recipes = useObjects<Recipe>('recipes', 'type=normal').data
  const chores = useG<ChoreRow[]>('/chores').data
  const tasks = useObjects<Task>('tasks', 'done=0').data
  const batteries = useG<BatteryRow[]>('/batteries').data
  const { products } = useMaster()
  const soon = useSoonDays()
  const [off, setOff] = useState<Kind[]>([])
  const [month, setMonth] = useState(now)

  const events: Event[] = []
  const push = (kind: Kind, id: string | number, date: string | null | undefined, title: string, to: string, badge?: string) => {
    const day = date?.slice(0, 10)
    if (day && !isNever(day) && day <= end && !off.includes(kind)) events.push({ key: `${kind}-${id}`, kind, date: day, title, to, badge })
  }
  for (const s of stock.data ?? []) {
    const date = s.best_before_date
    if (date) push('food', s.product_id, date, s.product.name, `/stock/${s.product_id}`, tone(date, s.due_type, soon))
  }
  for (const m of meals ?? []) {
    if (!m.done) push('meal', m.id, m.day, (m.type === 'recipe' ? recipes?.find((r) => r.id === m.recipe_id)?.name : m.type === 'product' ? products.get(m.product_id!)?.name : m.note) ?? 'Meal', '/mealplan')
  }
  for (const c of chores ?? []) push('chore', c.chore_id, c.next_estimated_execution_time, c.chore_name, '/chores')
  for (const t of tasks ?? []) push('task', t.id, t.due_date, t.name, '/tasks')
  for (const b of batteries ?? []) push('battery', b.battery_id, b.next_estimated_charge_time, b.battery.name, '/batteries')
  events.sort((a, b) => a.date.localeCompare(b.date) || a.title.localeCompare(b.title))

  const sectionOf = (date: string) => (date < now ? 'overdue' : date)
  const sections = Map.groupBy(events, (e) => sectionOf(e.date))
  const marked = new Set(events.map((e) => e.date))
  const start = firstWeekday()
  const days = monthGrid(month, start)

  return <Page title="Calendar" info="calendar" back="/more">
    <div className="card month">
      <div className="week-nav">
        <button className="icon-btn" aria-label="Previous month" onClick={() => setMonth(addMonths(month, -1))}><ChevronLeft /></button>
        <strong aria-live="polite">{formatMonth(month)}</strong>
        <button className="icon-btn" aria-label="Next month" onClick={() => setMonth(addMonths(month, 1))}><ChevronRight /></button>
      </div>
      <div className="month-grid">
        {days.slice(0, 7).map((d) => <span key={d} className="dow">{formatDay(d).match(/\p{L}+/u)?.[0].slice(0, 2)}</span>)}
        {days.map((d) => <button key={d} disabled={!marked.has(d)} aria-label={`${formatDate(d)}${marked.has(d) ? ', has items' : ''}`} aria-current={d === now ? 'date' : undefined}
          className={`${d.slice(0, 7) !== month.slice(0, 7) ? 'other' : ''} ${marked.has(d) ? 'has' : ''}`}
          onClick={() => document.getElementById(`day-${sectionOf(d)}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' })}>{Number(d.slice(8))}</button>)}
      </div>
    </div>
    <div className="chips">{(Object.keys(kinds) as Kind[]).map((k) => <button key={k} className="chip" aria-pressed={!off.includes(k)}
      onClick={() => setOff(off.includes(k) ? off.filter((x) => x !== k) : [...off, k])}>{kinds[k]}</button>)}</div>
    <Loaded q={stock}>{() => <>
      {!events.length && <Empty>Nothing with a date in the next 30 days.</Empty>}
      {[...sections].map(([key, list]) => <section key={key} id={`day-${key}`} className="section agenda">
        <header><h2>{key === 'overdue' ? 'Overdue' : key === now ? 'Today' : formatDay(key)}</h2></header>
        <ul className="rows">{list.map((e) => <li key={e.key}><Link className="row" to={e.to}>
          <span className="row-main"><b>{e.title}</b><small>{key === 'overdue' ? formatDate(e.date) : ''}</small></span>
          <span className={`badge ${e.badge ?? ''}`}>{kinds[e.kind]}</span>
        </Link></li>)}</ul>
      </section>)}
    </>}</Loaded>
  </Page>
}
