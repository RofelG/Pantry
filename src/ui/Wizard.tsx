import { useState, type ReactNode } from 'react'
import type { Topic } from '../lib/help.ts'
import { Info, Sheet } from './base.tsx'

export interface Step { title: string; info?: Topic; body: ReactNode; ok?: boolean; hide?: boolean }

/** One question per screen. "Save now" skips ahead once every step is valid. */
export function Wizard({ title, steps, save = 'Save', onSave, onClose }: { title: ReactNode; steps: Step[]; save?: string; onSave: () => Promise<boolean>; onClose: () => void }) {
  const [at, setAt] = useState(0)
  const [busy, setBusy] = useState(false)
  const shown = steps.filter((s) => !s.hide)
  const i = Math.min(at, shown.length - 1)
  const step = shown[i]
  const last = i === shown.length - 1
  const allOk = shown.every((s) => s.ok !== false)
  const submit = async () => {
    if (busy) return
    setBusy(true)
    if (await onSave()) onClose()
    else setBusy(false)
  }
  return <Sheet title={title} onClose={onClose} size="tall" footer={<>
    {i > 0 && <button className="btn" type="button" onClick={() => setAt(i - 1)}>Back</button>}
    {!last && <button className="btn quiet" type="button" disabled={!allOk || busy} onClick={submit}>{save} now</button>}
    <button className="btn primary" type="submit" form="wizard" disabled={busy || (last ? !allOk : step.ok === false)}>{last ? (busy ? 'Saving…' : save) : 'Next'}</button>
  </>}>
    {shown.length > 1 && <div className="progress" role="img" aria-label={`Step ${i + 1} of ${shown.length}`}>{shown.map((s, n) => <i key={s.title} className={n <= i ? 'on' : ''} />)}</div>}
    <form id="wizard" className="step" key={step.title} onSubmit={(e) => { e.preventDefault(); if (last) { if (allOk) void submit() } else if (step.ok !== false) setAt(i + 1) }}>
      <h3>{step.title}{step.info && <Info topic={step.info} />}</h3>
      {step.body}
    </form>
  </Sheet>
}
