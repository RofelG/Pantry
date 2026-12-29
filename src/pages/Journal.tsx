import { useInfiniteQuery } from '@tanstack/react-query'
import { Undo2 } from 'lucide-react'
import { useState } from 'react'
import { grocy, where } from '../lib/api.ts'
import { act, num, qty, useMaster } from '../lib/data.ts'
import { formatDate } from '../lib/dates.ts'
import { describeLog } from '../lib/stock.ts'
import type { LogRow } from '../lib/types.ts'
import { Empty, Loaded, Page } from '../ui/base.tsx'
import '../stock.css'

const PAGE = 50
const types = [
  { value: '', label: 'All' }, { value: 'transaction_type=purchase', label: 'Added' }, { value: 'transaction_type=consume', label: 'Used' },
  { value: 'transaction_type=product-opened', label: 'Opened' }, { value: 'transaction_type§^transfer', label: 'Moved' },
  { value: 'transaction_type=inventory-correction', label: 'Corrected' },
]

export function LogList({ rows }: { rows: LogRow[] }) {
  const { products, units, locations } = useMaster()
  // An edit is booked as a before and an after row; only the after row says something.
  const shown = rows.filter((r) => r.transaction_type !== 'stock-edit-old')
  return <ul className="rows">
    {shown.map((r, i) => {
      const product = products.get(r.product_id)
      const unit = units.get(product?.qu_id_stock ?? 0)
      const amount = Math.abs(r.amount)
      const text = describeLog(r, product?.name ?? 'a deleted product', unit ? qty(amount, unit) : num(amount), locations.get(r.location_id ?? 0)?.name)
      const first = shown.findIndex((x) => x.transaction_id === r.transaction_id) === i
      return <li className="row" key={r.id}>
        <span className={`row-main log-text ${r.undone ? 'undone' : ''}`}>
          <b>{text}</b>
          <small>{formatDate(r.row_created_timestamp.slice(0, 10))}, {r.row_created_timestamp.slice(11, 16)}{r.undone ? ' · undone' : ''}</small>
        </span>
        {!r.undone && first && <button type="button" className="row-act" aria-label={`Undo: ${text}`}
          onClick={() => act(() => grocy.post(`/stock/transactions/${r.transaction_id}/undo`), 'Undone')}><Undo2 size={20} /></button>}
      </li>
    })}
  </ul>
}

export default function Journal() {
  const [type, setType] = useState('')
  const q = useInfiniteQuery({
    queryKey: ['g', 'journal', type],
    initialPageParam: 0,
    queryFn: ({ pageParam }) => grocy.get<LogRow[]>(`/objects/stock_log${type ? `${where(type)}&` : '?'}order=id:desc&limit=${PAGE}&offset=${pageParam}`),
    getNextPageParam: (last, all) => (last.length === PAGE ? all.length * PAGE : undefined),
  })
  return <Page title="Journal" info="journal" back="/more">
    <div className="chips" role="group" aria-label="Show">
      {types.map((t) => <button type="button" className="chip" key={t.label} aria-pressed={t.value === type} onClick={() => setType(t.value)}>{t.label}</button>)}
    </div>
    <Loaded q={q}>{(data) => {
      const rows = data.pages.flat()
      if (!rows.length) return <Empty>Nothing here yet. Changes to your stock will show up in this list.</Empty>
      return <>
        <LogList rows={rows} />
        {q.hasNextPage && <button type="button" className="btn wide" disabled={q.isFetchingNextPage} onClick={() => q.fetchNextPage()}>{q.isFetchingNextPage ? 'Loading…' : 'Load more'}</button>}
      </>
    }}</Loaded>
  </Page>
}
