import { Check, Plus, RotateCcw } from 'lucide-react'
import { useState } from 'react'
import { grocy, where } from '../lib/api.ts'
import { relative, today } from '../lib/dates.ts'
import { act, useG, useObjects } from '../lib/data.ts'
import type { Named, Task, User } from '../lib/types.ts'
import { Empty, Loaded, Page, Section } from '../ui/base.tsx'
import { TaskWizard } from '../ui/TaskWizard.tsx'
import '../household.css'

export default function Tasks() {
  const open = useObjects<Task>('tasks', 'done=0')
  const done = useG<Task[]>(`/objects/tasks${where('done=1')}&order=done_timestamp%3Adesc&limit=30`).data
  const users = useG<User[]>('/users').data
  const categories = useObjects<Named>('task_categories').data
  const [editing, setEditing] = useState<Task | 'new'>()
  const add = <button className="btn primary small" onClick={() => setEditing('new')}><Plus size={18} /> New task</button>

  const toggle = (t: Task) => {
    const [to, back] = t.done ? ['undo', 'complete'] : ['complete', 'undo']
    void act(() => grocy.post(`/tasks/${t.id}/${to}`), () => ({
      text: t.done ? `${t.name} is open again` : `${t.name} done`, undo: () => grocy.post(`/tasks/${t.id}/${back}`),
    }))
  }

  const list = (items: Task[]) => <ul className="rows">{items.map((t) => <li key={t.id} className={`row ${t.done ? 'is-done' : ''}`}>
    <button className="row-tap" onClick={() => setEditing(t)}>
      <span className="row-main"><b>{t.name}</b>
        <small>{[t.due_date && relative(t.due_date), users?.find((u) => u.id === t.assigned_to_user_id)?.display_name, categories?.find((c) => c.id === t.category_id)?.name].filter(Boolean).join(' · ')}</small>
      </span>
    </button>
    <button className="row-act" aria-label={t.done ? `Reopen ${t.name}` : `Mark ${t.name} done`} onClick={() => toggle(t)}>
      {t.done ? <><RotateCcw size={20} /> Reopen</> : <><Check size={20} /> Done</>}</button>
  </li>)}</ul>

  return <Page title="Tasks" info="tasks" back="/more" action={add}>
    <Loaded q={open}>{(all) => {
      const sorted = [...all].sort((a, b) => (a.due_date || '9').localeCompare(b.due_date || '9') || a.name.localeCompare(b.name))
      const now = today()
      const groups: [string, Task[]][] = [
        ['Overdue', sorted.filter((t) => t.due_date && t.due_date < now)],
        ['Today', sorted.filter((t) => t.due_date === now)],
        ['Upcoming', sorted.filter((t) => t.due_date && t.due_date > now)],
        ['No date', sorted.filter((t) => !t.due_date)],
      ]
      if (!all.length) return <Empty action={add}>Nothing to do. Add a task when something comes up.</Empty>
      return <>{groups.map(([title, items]) => !!items.length && <Section key={title} title={title}>{list(items)}</Section>)}</>
    }}</Loaded>
    {!!done?.length && <details className="done-list">
      <summary>Done recently</summary>
      {list(done)}
    </details>}
    {editing && <TaskWizard task={editing === 'new' ? undefined : editing} onClose={() => setEditing(undefined)} />}
  </Page>
}
