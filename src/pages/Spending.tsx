import { useState } from 'react'
import { useMaster, useMoney, useObjects } from '../lib/data.ts'
import { formatDate, today } from '../lib/dates.ts'
import { periodRange, spendTotals, type Period } from '../lib/stock.ts'
import type { LogRow } from '../lib/types.ts'
import { Empty, Loaded, Page, Section } from '../ui/base.tsx'
import '../stock.css'

const periods: { value: Period; label: string }[] = [
  { value: 'month', label: 'This month' }, { value: 'last', label: 'Last month' }, { value: 'quarter', label: '3 months' }, { value: 'year', label: '12 months' },
]

export default function Spending() {
  const [period, setPeriod] = useState<Period>('month')
  const [from, to] = periodRange(period, today())
  const q = useObjects<LogRow & { shopping_location_id: number | null }>('stock_log', 'transaction_type=purchase', 'undone=0', `purchased_date>=${from}`, `purchased_date<=${to}`)
  const { products, groups, stores } = useMaster()
  const money = useMoney()

  const bars = (title: string, parts: [string, number][]) => <Section title={title}>
    <ul className="rows">
      {parts.map(([name, sum]) => <li className="row bar-row" key={name}>
        <span className="bar-label"><b>{name}</b><span>{money(sum)}</span></span>
        <span className="bar" aria-hidden><i style={{ width: `${Math.max(2, (sum / parts[0][1]) * 100)}%` }} /></span>
      </li>)}
    </ul>
  </Section>

  return <Page title="Spending" info="spending" back="/more">
    <div className="chips" role="group" aria-label="Period">
      {periods.map((p) => <button type="button" className="chip" key={p.value} aria-pressed={p.value === period} onClick={() => setPeriod(p.value)}>{p.label}</button>)}
    </div>
    <Loaded q={q}>{(rows) => {
      const byGroup = spendTotals(rows, (r) => groups.get(products.get(r.product_id)?.product_group_id ?? 0)?.name ?? 'No group')
      const byStore = spendTotals(rows, (_, i) => stores.get(rows[i].shopping_location_id ?? 0)?.name ?? 'No store')
      if (!byGroup.total) return <Empty>No prices recorded between {formatDate(from)} and {formatDate(to)}. Enter what you paid when adding products.</Empty>
      return <>
        <p className="total"><b>{money(byGroup.total)}</b><small>{formatDate(from)} to {formatDate(to)}</small></p>
        {bars('By product group', byGroup.parts)}
        {bars('By store', byStore.parts)}
      </>
    }}</Loaded>
  </Page>
}
