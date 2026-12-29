import { BatteryCharging, Plus } from 'lucide-react'
import { useState } from 'react'
import { grocy } from '../lib/api.ts'
import { isNever, nowStamp, relative, today } from '../lib/dates.ts'
import { act, useG, useSoonDays } from '../lib/data.ts'
import type { BatteryRow } from '../lib/types.ts'
import { tone } from '../lib/urgency.ts'
import { Empty, Loaded, Page } from '../ui/base.tsx'
import { EntityForm, type Row } from '../ui/EntityForm.tsx'
import { useKinds } from './manageKinds.ts'
import '../household.css'

const next = (b: BatteryRow) => (b.next_estimated_charge_time && !isNever(b.next_estimated_charge_time) ? b.next_estimated_charge_time.slice(0, 10) : null)

export default function Batteries() {
  const batteries = useG<BatteryRow[]>('/batteries')
  const soon = useSoonDays()
  const kinds = useKinds()
  const [editing, setEditing] = useState<Row | 'new'>()
  const add = <button className="btn primary small" onClick={() => setEditing('new')}><Plus size={18} /> Add battery</button>

  const charged = (b: BatteryRow) => void act(
    () => grocy.post<{ id: number }>(`/batteries/${b.battery_id}/charge`, { tracked_time: nowStamp() }),
    (r) => ({ text: `${b.battery.name} charged`, undo: () => grocy.post(`/batteries/charge-cycles/${r.id}/undo`) }))

  return <Page title="Batteries" info="batteries" back="/more" action={add}>
    <Loaded q={batteries}>{(all) => {
      if (!all.length) return <Empty action={add}>No batteries yet.</Empty>
      return <ul className="rows">{[...all].sort((a, b) => (next(a) ?? '9').localeCompare(next(b) ?? '9')).map((b) => {
        const d = next(b)
        return <li key={b.battery_id} className="row">
          <button className="row-tap" onClick={() => setEditing({ ...b.battery })}>
            <span className="row-main"><b>{b.battery.name}</b>
              <small>{[b.battery.used_in, b.last_tracked_time ? `charged ${relative(b.last_tracked_time.slice(0, 10)).toLowerCase()}` : 'never charged'].filter(Boolean).join(' · ')}</small>
              {d && <span className={`badge ${tone(d, 2, soon)}`}>{d <= today() ? 'Charge now' : `Due ${relative(d).toLowerCase()}`}</span>}
            </span>
          </button>
          <button className="row-act" aria-label={`Charged: ${b.battery.name}`} onClick={() => charged(b)}><BatteryCharging size={20} /> Charged</button>
        </li>
      })}</ul>
    }}</Loaded>
    {editing && <EntityForm {...kinds.batteries} row={editing === 'new' ? undefined : editing} onClose={() => setEditing(undefined)} />}
  </Page>
}
