import { Archive, Barcode, BatteryCharging, Box, ClipboardList, Coffee, ListChecks, MapPin, Plus, Repeat, Ruler, ShoppingCart, Store, Tags, Utensils, type LucideIcon } from 'lucide-react'
import { useState } from 'react'
import { Link, useParams } from 'react-router'
import { useObjects } from '../lib/data.ts'
import { Empty, Loaded, Page } from '../ui/base.tsx'
import { EntityForm, type Row } from '../ui/EntityForm.tsx'
import { matches, SearchBox } from '../ui/pickers.tsx'
import { useKinds, type Kind } from './manageKinds.ts'
import '../household.css'

const icons: Record<string, LucideIcon> = {
  products: Box, places: MapPin, stores: Store, units: Ruler, conversions: Repeat, groups: Tags, barcodes: Barcode, chores: ListChecks,
  batteries: BatteryCharging, taskcategories: ClipboardList, equipment: Coffee, mealsections: Utensils, shoppinglists: ShoppingCart,
}

export default function Manage() {
  const kinds = useKinds()
  const { kind } = useParams()
  if (kind && kinds[kind]) return <KindList key={kind} kind={kinds[kind]} />
  return <Page title="Manage" info="manage" back="/more">
    <div className="actions">{Object.entries(kinds).map(([key, k]) => <Tile key={key} to={key} kind={k} />)}</div>
  </Page>
}

function Tile({ to, kind }: { to: string; kind: Kind }) {
  const { data } = useObjects<Row>(kind.entity)
  const Icon = icons[to] ?? Archive
  return <Link className="action" to={`/manage/${to}`}>
    <Icon /><span>{kind.title}</span>
    <small className="muted">{data ? data.filter(kind.filter ?? (() => true)).length : '…'}</small>
  </Link>
}

function KindList({ kind }: { kind: Kind }) {
  const list = useObjects<Row>(kind.entity)
  const [q, setQ] = useState('')
  const [editing, setEditing] = useState<Row | 'new'>()
  const add = <button className="btn primary small" onClick={() => setEditing('new')}><Plus size={18} /> Add</button>
  return <Page title={kind.title} info="manage" back="/manage" action={add}>
    <SearchBox value={q} onChange={setQ} placeholder={`Search ${kind.title.toLowerCase()}`} />
    <Loaded q={list}>{(all) => {
      const rows = all.filter(kind.filter ?? (() => true))
        .filter((r) => !q || matches(`${kind.label(r)} ${kind.sub?.(r) ?? ''}`, q))
        .sort((a, b) => kind.label(a).localeCompare(kind.label(b)))
      if (!rows.length) return <Empty action={!q && add}>{q ? 'Nothing matches your search.' : `No ${kind.title.toLowerCase()} yet.`}</Empty>
      return <ul className="rows">{rows.map((r) => <li key={String(r.id)}>
        <button className="row" onClick={() => setEditing(r)}>
          <span className="row-main"><b>{kind.label(r)}</b><small>{kind.sub?.(r)}</small></span>
          {r.active === 0 && <span className="badge">Hidden</span>}
        </button>
      </li>)}</ul>
    }}</Loaded>
    {editing === 'new' && <EntityForm {...kind} onClose={() => setEditing(undefined)} />}
    {editing && editing !== 'new' && <EntityForm {...kind} row={editing} onClose={() => setEditing(undefined)} />}
  </Page>
}
