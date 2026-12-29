/** Builds the daily reminder text. No I/O here, so it is easy to test. */
export interface DigestPrefs {
  time: string // HH:MM, in the device's own timezone
  timezone: string
  expiry: boolean
  missing: boolean
  chores: boolean
  tasks: boolean
  batteries: boolean
}

export interface DigestData {
  expired: string[]
  dueSoon: string[]
  missing: string[]
  chores: string[]
  tasks: string[]
  batteries: string[]
}

function names(list: string[]): string {
  return list.length <= 3 ? list.join(', ') : `${list.slice(0, 3).join(', ')} and ${list.length - 3} more`
}

export function buildDigest(d: DigestData, p: DigestPrefs): { title: string; body: string } | null {
  const lines: string[] = []
  const add = (on: boolean, label: string, list: string[]) => {
    if (on && list.length) lines.push(`${label}: ${names(list)}`)
  }
  add(p.expiry, 'Past date', d.expired)
  add(p.expiry, 'Use soon', d.dueSoon)
  add(p.missing, 'Running low', d.missing)
  add(p.chores, 'Chores', d.chores)
  add(p.tasks, 'Tasks', d.tasks)
  add(p.batteries, 'Charge', d.batteries)
  if (!lines.length) return null
  const food = p.expiry ? d.expired.length + d.dueSoon.length : 0
  return { title: food ? `${food} ${food === 1 ? 'item needs' : 'items need'} using` : 'Today at home', body: lines.join('\n') }
}

/** Local date and HH:MM in a timezone. */
export function localNow(timezone: string, now = new Date()): { date: string; time: string } {
  const [date, time] = now.toLocaleString('sv-SE', { timeZone: timezone }).split(' ')
  return { date, time: time.slice(0, 5) }
}

/** Due once the chosen time has passed today and nothing was sent yet today. */
export function isDue(prefs: DigestPrefs, lastSent: string | undefined, now = new Date()): boolean {
  const { date, time } = localNow(prefs.timezone, now)
  return time >= prefs.time && lastSent !== date
}
