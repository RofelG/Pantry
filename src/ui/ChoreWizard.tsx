import { useState } from 'react'
import { grocy } from '../lib/api.ts'
import { nowStamp, today } from '../lib/dates.ts'
import { act, useG } from '../lib/data.ts'
import type { User } from '../lib/types.ts'
import { Choice } from './base.tsx'
import { DateField } from './DatePicker.tsx'
import { Wizard } from './Wizard.tsx'

export function ChoreWizard({ choreId, name, dateOnly, onClose, onDone }: { choreId: number; name: string; dateOnly: boolean; onClose: () => void; onDone?: () => void }) {
  const users = useG<User[]>('/users').data ?? []
  const me = useG<User[]>('/user').data?.[0]
  const [picked, setWho] = useState<number>()
  const [date, setDate] = useState(today())
  const [time, setTime] = useState(() => nowStamp().slice(11, 16))
  const who = picked ?? me?.id

  const save = async () => {
    const ok = await act(() => grocy.post<{ id: number }>(`/chores/${choreId}/execute`, {
      tracked_time: `${date} ${dateOnly ? '00:00' : time}:00`, done_by: who, skipped: false,
    }), (r) => ({ text: `${name} done`, undo: () => grocy.post(`/chores/executions/${r.id}/undo`) }))
    if (ok) onDone?.()
    return ok
  }

  return <Wizard title={name} onSave={save} onClose={onClose} steps={[
    { title: 'Who did it?', info: 'chores', ok: !!who, body:
      <Choice label="Person" value={who ?? 0} onChange={setWho} options={users.map((u) => ({ value: u.id, label: u.display_name }))} /> },
    { title: 'When?', ok: dateOnly || !!time, body: <>
      <DateField label="Day" kind="past" value={date} onChange={(d) => d && setDate(d)} />
      {!dateOnly && <label className="field">Time<input type="time" value={time} onChange={(e) => setTime(e.target.value)} /></label>}
    </> },
  ]} />
}
