import { useEffect, useState } from 'react'
import { readTheme, setTheme, type Theme } from '../App.tsx'
import { request } from '../lib/api.ts'
import { act, useConfig, useFlag, useG } from '../lib/data.ts'
import { currentSubscription, disablePush, enablePush, pushSupported, savedPrefs, testPush, type PushPrefs } from '../lib/push.ts'
import { toast } from '../ui/toast.ts'
import { Choice, Confirm, Loaded, Page, Section, Segments, Switch } from '../ui/base.tsx'
import { Wizard } from '../ui/Wizard.tsx'

const times = [
  { value: '07:00', label: 'Morning', hint: '7:00' },
  { value: '12:00', label: 'Midday', hint: '12:00' },
  { value: '17:00', label: 'Before dinner', hint: '17:00' },
]

function useTopics() {
  const flag = useFlag()
  const all: { key: Exclude<keyof PushPrefs, 'time'>; label: string; hint: string; on: boolean }[] = [
    { key: 'expiry', label: 'Food to use', hint: 'Past its date or close to it', on: true },
    { key: 'missing', label: 'Running low', hint: 'Below your minimum amount', on: true },
    { key: 'chores', label: 'Chores', hint: 'Due today or overdue', on: flag('CHORES') },
    { key: 'tasks', label: 'Tasks', hint: 'Due today or overdue', on: flag('TASKS') },
    { key: 'batteries', label: 'Batteries', hint: 'Ready to be charged', on: flag('BATTERIES') },
  ]
  return all.filter((t) => t.on)
}

function NotificationWizard({ serverKey, onClose }: { serverKey: string; onClose: () => void }) {
  const topics = useTopics()
  const [prefs, setPrefs] = useState<PushPrefs>(() => savedPrefs() ?? { time: '07:00', expiry: true, missing: true, chores: true, tasks: true, batteries: true })
  const chosen = topics.some((t) => prefs[t.key])
  // Parts switched off in Grocy are never sent, whatever was saved earlier.
  const sent: PushPrefs = { ...prefs, chores: false, tasks: false, batteries: false, ...Object.fromEntries(topics.map((t) => [t.key, prefs[t.key]])) }
  return <Wizard title="Daily reminder" save="Turn on" onClose={onClose}
    onSave={() => act(() => enablePush(serverKey, sent), 'Notifications are on')}
    steps={[
      {
        title: 'What should it tell you?', info: 'notifications', ok: chosen,
        body: <>{topics.map((t) => <Switch key={t.key} label={t.label} hint={t.hint} checked={prefs[t.key]} onChange={(v) => setPrefs({ ...prefs, [t.key]: v })} />)}</>,
      },
      {
        title: 'When?', ok: !!prefs.time,
        body: <>
          <Choice label="Time of day" options={times} value={prefs.time} onChange={(time) => setPrefs({ ...prefs, time })} />
          <div className="field"><label htmlFor="time">Or another time</label>
            <input id="time" type="time" value={prefs.time} onChange={(e) => setPrefs({ ...prefs, time: e.target.value })} /></div>
        </>,
      },
    ]} />
}

function Notifications() {
  const serverKey = useConfig().data?.pushKey
  const [on, setOn] = useState(false)
  const [editing, setEditing] = useState(false)
  const [busy, setBusy] = useState(false)
  const check = () => currentSubscription().then((s) => setOn(!!s && !!savedPrefs() && Notification.permission === 'granted'))
  useEffect(() => { if (!editing) void check() }, [editing])
  const run = async (change: () => Promise<unknown>, done: string) => {
    setBusy(true)
    await act(change, done)
    await check()
    setBusy(false)
  }
  return <Section title="Notifications" info="notifications">
    <div className="card stack">
      {!pushSupported()
        ? <p>This browser cannot receive notifications here. On iPhone or iPad, first add the app to your Home Screen (tap Share, then “Add to Home Screen”) and open it from there.</p>
        : on ? <>
          <p>This device gets a daily reminder at <b>{savedPrefs()?.time}</b>.</p>
          <button className="btn primary" disabled={busy} onClick={() => setEditing(true)}>Change reminder</button>
          <button className="btn" disabled={busy} onClick={() => run(testPush, 'Test sent')}>Send a test</button>
          <button className="btn quiet" disabled={busy} onClick={() => run(disablePush, 'Notifications are off')}>Turn off</button>
        </> : <>
          <p>Get one reminder a day about food to use and jobs that are due.</p>
          <button className="btn primary" disabled={!serverKey} onClick={() => setEditing(true)}>Turn on notifications</button>
        </>}
    </div>
    {editing && serverKey && <NotificationWizard serverKey={serverKey} onClose={() => setEditing(false)} />}
  </Section>
}

async function signOut(everywhere: boolean) {
  // Best effort: a device that is signing out should stop getting reminders.
  await disablePush().catch(() => undefined)
  try {
    await request('POST', everywhere ? '/api/logout-all' : '/api/logout')
    window.dispatchEvent(new Event('signed-out'))
  } catch (e) {
    toast((e as Error).message, { error: true })
  }
}

export default function Settings() {
  const [theme, choose] = useState<Theme>(readTheme)
  const [asking, setAsking] = useState(false)
  const info = useG<{ grocy_version: { Version: string; ReleaseDate: string }; php_version: string; sqlite_version: string }>('/system/info')
  return <Page title="Settings">
    <Notifications />
    <Section title="Appearance">
      <Segments<Theme> label="Theme" value={theme} onChange={(t) => { setTheme(t); choose(t) }}
        options={[{ value: 'system', label: 'System' }, { value: 'light', label: 'Light' }, { value: 'dark', label: 'Dark' }]} />
    </Section>
    <Section title="About" info="offline">
      <div className="card stack">
        {/* Outside Loaded: the app's own version shows while Grocy is loading or unreachable. */}
        <dl className="kv"><dt>Pantry</dt><dd>{__APP_VERSION__}</dd></dl>
        <Loaded q={info}>{(d) => <dl className="kv">
          <dt>Grocy</dt><dd>{d.grocy_version.Version} ({d.grocy_version.ReleaseDate})</dd>
          <dt>PHP</dt><dd>{d.php_version}</dd>
          <dt>SQLite</dt><dd>{d.sqlite_version}</dd>
        </dl>}</Loaded>
      </div>
    </Section>
    <Section title="Sign out" info="signOut">
      <div className="card stack">
        <button className="btn" onClick={() => signOut(false)}>Sign out</button>
        <button className="btn danger-quiet" onClick={() => setAsking(true)}>Sign out everywhere</button>
      </div>
    </Section>
    {asking && <Confirm title="Sign out everywhere?" text="Every phone and computer will need the password again, including this one." yes="Sign out everywhere"
      onYes={() => signOut(true)} onClose={() => setAsking(false)} />}
  </Page>
}
