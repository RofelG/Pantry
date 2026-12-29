import { Check, Plus } from 'lucide-react'
import { useState } from 'react'
import { grocy } from '../lib/api.ts'
import { isNever, nowStamp, relative, today } from '../lib/dates.ts'
import { act, useG } from '../lib/data.ts'
import type { ChoreRow, User } from '../lib/types.ts'
import { Empty, Loaded, Page, Section, Sheet } from '../ui/base.tsx'
import { ChoreWizard } from '../ui/ChoreWizard.tsx'
import { EntityForm, type Row } from '../ui/EntityForm.tsx'
import { useKinds } from './manageKinds.ts'
import '../household.css'

const next = (c: ChoreRow) => (c.next_estimated_execution_time && !isNever(c.next_estimated_execution_time) ? c.next_estimated_execution_time : null)
const isOverdue = (c: ChoreRow) => {
  const d = next(c)
  return !!d && (c.track_date_only ? d.slice(0, 10) < today() : d < nowStamp())
}
const dueText = (d: string | null) => (d ? `Due ${relative(d.slice(0, 10)).toLowerCase()}` : 'No schedule')
const lastText = (d: string | null) => (d ? `last done ${relative(d.slice(0, 10)).toLowerCase()}` : 'never done')

export default function Chores() {
  const chores = useG<ChoreRow[]>('/chores')
  const me = useG<User[]>('/user').data?.[0]
  const kinds = useKinds()
  const [open, setOpen] = useState<ChoreRow>()
  const [adding, setAdding] = useState(false)
  const add = <button className="btn primary small" onClick={() => setAdding(true)}><Plus size={18} /> New chore</button>

  const done = (c: ChoreRow) => void act(
    () => grocy.post<{ id: number }>(`/chores/${c.chore_id}/execute`, { tracked_time: nowStamp(), done_by: me?.id, skipped: false }),
    (r) => ({ text: `${c.chore_name} done`, undo: () => grocy.post(`/chores/executions/${r.id}/undo`) }))

  const list = (items: ChoreRow[]) => <ul className="rows">{items.map((c) => <li key={c.chore_id} className="row">
    <button className="row-tap" onClick={() => setOpen(c)}>
      <span className="row-main">
        <b>{c.chore_name}</b>
        <small><span className={isOverdue(c) ? 'late' : ''}>{dueText(next(c))}</span>
          {c.next_execution_assigned_user && ` · ${c.next_execution_assigned_user.display_name}`} · {lastText(c.last_tracked_time)}</small>
      </span>
    </button>
    <button className="row-act" aria-label={`Done: ${c.chore_name}`} onClick={() => done(c)}><Check size={20} /> Done</button>
  </li>)}</ul>

  return <Page title="Chores" info="chores" back="/more" action={add}>
    <Loaded q={chores}>{(all) => {
      if (!all.length) return <Empty action={add}>No chores yet. Add a job that repeats.</Empty>
      const sorted = [...all].sort((a, b) => (next(a) ?? '9').localeCompare(next(b) ?? '9'))
      const late = sorted.filter(isOverdue)
      const rest = sorted.filter((c) => !isOverdue(c))
      return <>
        {!!late.length && <Section title="Overdue">{list(late)}</Section>}
        {!!rest.length && <Section title="Coming up">{list(rest)}</Section>}
      </>
    }}</Loaded>
    {open && <ChoreSheet chore={open} onClose={() => setOpen(undefined)} />}
    {adding && <EntityForm {...kinds.chores} onClose={() => setAdding(false)} />}
  </Page>
}

interface Details {
  chore: Row & { description: string | null }
  last_tracked: string | null; tracked_count: number; last_done_by: User | null
  next_estimated_execution_time: string | null; next_execution_assigned_user: User | null
}

function ChoreSheet({ chore, onClose }: { chore: ChoreRow; onClose: () => void }) {
  const q = useG<Details>(`/chores/${chore.chore_id}`)
  const kinds = useKinds()
  const [mode, setMode] = useState<'log' | 'edit'>()

  if (mode === 'log') return <ChoreWizard choreId={chore.chore_id} name={chore.chore_name} dateOnly={!!chore.track_date_only} onClose={() => setMode(undefined)} onDone={onClose} />
  if (mode === 'edit' && q.data) return <EntityForm {...kinds.chores} row={q.data.chore} onClose={onClose} />

  return <Sheet title={chore.chore_name} onClose={onClose} info="chores">
    <Loaded q={q}>{(d) => <>
      {d.chore.description && <p>{d.chore.description}</p>}
      <dl className="kv">
        <dt>Next</dt><dd>{dueText(next(chore))}</dd>
        {d.next_execution_assigned_user && <><dt>Whose turn</dt><dd>{d.next_execution_assigned_user.display_name}</dd></>}
        <dt>Last done</dt><dd>{d.last_tracked ? relative(d.last_tracked.slice(0, 10)) : 'Never'}{d.last_done_by && ` by ${d.last_done_by.display_name}`}</dd>
        <dt>Times done</dt><dd>{d.tracked_count}</dd>
      </dl>
      <div className="stack">
        <button className="btn primary wide" onClick={() => setMode('log')}>Done, with details</button>
        <button className="btn wide" onClick={async () => {
          if (await act(() => grocy.post<{ id: number }>(`/chores/${chore.chore_id}/execute`, { tracked_time: nowStamp(), skipped: true }),
            (r) => ({ text: 'Skipped this time', undo: () => grocy.post(`/chores/executions/${r.id}/undo`) }))) onClose()
        }}>Skip this time</button>
        <button className="btn wide" onClick={() => setMode('edit')}>Edit chore</button>
      </div>
    </>}</Loaded>
  </Sheet>
}
