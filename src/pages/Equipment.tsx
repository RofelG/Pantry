import { FileText, Plus } from 'lucide-react'
import { useState } from 'react'
import { fileUrl } from '../lib/api.ts'
import { useObjects } from '../lib/data.ts'
import type { Equipment as Item } from '../lib/types.ts'
import { Empty, Loaded, Page, Sheet } from '../ui/base.tsx'
import { EntityForm, Html, type Row } from '../ui/EntityForm.tsx'
import { useKinds } from './manageKinds.ts'
import '../household.css'

export default function Equipment() {
  const items = useObjects<Item>('equipment')
  const kinds = useKinds()
  const [openId, setOpenId] = useState<number>()
  const [editing, setEditing] = useState<Row | 'new'>()
  const open = items.data?.find((x) => x.id === openId)
  const add = <button className="btn primary small" onClick={() => setEditing('new')}><Plus size={18} /> Add</button>

  return <Page title="Equipment" info="equipment" back="/more" action={add}>
    <Loaded q={items}>{(all) => {
      if (!all.length) return <Empty action={add}>No equipment yet. Keep notes and manuals for your appliances here.</Empty>
      return <ul className="rows">{[...all].sort((a, b) => a.name.localeCompare(b.name)).map((x) => <li key={x.id}>
        <button className="row" onClick={() => setOpenId(x.id)}>
          <span className="row-main"><b>{x.name}</b>{x.instruction_manual_file_name && <small>Has a manual</small>}</span>
        </button>
      </li>)}</ul>
    }}</Loaded>
    {open && !editing && <Sheet title={open.name} size="tall" onClose={() => setOpenId(undefined)}
      footer={<button className="btn" onClick={() => setEditing({ ...open })}>Edit</button>}>
      {open.instruction_manual_file_name && <a className="btn wide" href={fileUrl('equipmentmanuals', open.instruction_manual_file_name)} target="_blank" rel="noreferrer"><FileText size={20} /> Open manual</a>}
      {open.description ? <Html html={open.description} /> : <p className="muted">No notes yet.</p>}
    </Sheet>}
    {editing && <EntityForm {...kinds.equipment} row={editing === 'new' ? undefined : editing} onClose={() => setEditing(undefined)} />}
  </Page>
}
