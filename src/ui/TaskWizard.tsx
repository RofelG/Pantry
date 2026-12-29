import { Trash2 } from 'lucide-react'
import { useState } from 'react'
import { grocy } from '../lib/api.ts'
import { addDays, today } from '../lib/dates.ts'
import { act, useG, useObjects } from '../lib/data.ts'
import type { Named, Task, User } from '../lib/types.ts'
import { Choice, Confirm } from './base.tsx'
import { DateField } from './DatePicker.tsx'
import { Wizard } from './Wizard.tsx'

export function TaskWizard({ task, onClose }: { task?: Task; onClose: () => void }) {
  const users = useG<User[]>('/users').data ?? []
  const categories = useObjects<Named>('task_categories').data ?? []
  const [name, setName] = useState(task?.name ?? '')
  const [notes, setNotes] = useState(task?.description ?? '')
  const [due, setDue] = useState(task?.due_date?.slice(0, 10) || null)
  const [who, setWho] = useState(task?.assigned_to_user_id ?? null)
  const [category, setCategory] = useState(task?.category_id ?? null)
  const [asking, setAsking] = useState(false)

  const save = () => act(() => {
    const body = { name: name.trim(), description: notes.trim() || null, due_date: due, assigned_to_user_id: who, category_id: category }
    return task ? grocy.put(`/objects/tasks/${task.id}`, body) : grocy.post('/objects/tasks', body)
  }, task ? 'Task saved' : 'Task added')

  return <>
    <Wizard title={task ? 'Edit task' : 'New task'} onSave={save} onClose={onClose} steps={[
      { title: 'What needs doing?', info: 'tasks', ok: !!name.trim(), body: <div className="form">
        <label className="field">Task<input value={name} autoFocus={!task} onChange={(e) => setName(e.target.value)} autoComplete="off" /></label>
        <label className="field">Notes (optional)<textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} /></label>
        {task && <button type="button" className="btn danger-quiet" onClick={() => setAsking(true)}><Trash2 size={18} /> Delete task</button>}
      </div> },
      { title: 'When is it due?', body: <>
        <div className="chips">{([['Today', today()], ['Tomorrow', addDays(today(), 1)], ['In a week', addDays(today(), 7)], ['No date', null]] as const).map(([label, d]) =>
          <button type="button" className="chip" key={label} aria-pressed={due === d} onClick={() => setDue(d)}>{label}</button>)}</div>
        <DateField label="Due date" value={due} onChange={setDue} clearable />
      </> },
      { title: 'Who and what kind? (optional)', body: <>
        <h4>Who</h4>
        <Choice label="Who" value={who} onChange={setWho} options={[{ value: null, label: 'Anyone' }, ...users.map((u) => ({ value: u.id as number | null, label: u.display_name }))]} />
        <h4>Category</h4>
        <Choice label="Category" value={category} onChange={setCategory}
          options={[{ value: null, label: 'None' }, ...categories.filter((c) => c.active !== 0 || c.id === category).map((c) => ({ value: c.id as number | null, label: c.name }))]} />
      </> },
    ]} />
    {asking && task && <Confirm title="Delete task?" text={`“${task.name}” will be removed. This cannot be undone.`} yes="Delete" onClose={() => setAsking(false)}
      onYes={async () => { if (await act(() => grocy.del(`/objects/tasks/${task.id}`), 'Task deleted')) onClose() }} />}
  </>
}
