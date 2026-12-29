/** Dates are plain YYYY-MM-DD strings, so timezones can never shift a day. */
export const NEVER = '2999-12-31'
const DAY = 86_400_000
const pad = (n: number) => String(n).padStart(2, '0')
const utc = (d: string) => Date.parse(`${d.slice(0, 10)}T00:00:00Z`)
const iso = (ms: number) => new Date(ms).toISOString().slice(0, 10)

export function today(): string {
  const d = new Date()
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}
export function nowStamp(): string {
  const d = new Date()
  return `${today()} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`
}
export const addDays = (d: string, n: number) => iso(utc(d) + n * DAY)

/** Clamps to the month's last day: 31 Jan + 1 month = 28 Feb. */
export function addMonths(d: string, n: number): string {
  const [y, m, day] = d.split('-').map(Number)
  const last = new Date(Date.UTC(y, m + n, 0)).getUTCDate()
  return iso(Date.UTC(y, m - 1 + n, Math.min(day, last)))
}
export const daysUntil = (d: string, from = today()) => Math.round((utc(d) - utc(from)) / DAY)
export const isNever = (d: string | null | undefined) => !!d && d >= '2888-01-01'

const fmt = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(undefined, { ...o, timeZone: 'UTC' })
const short = fmt({ day: 'numeric', month: 'short' })
const full = fmt({ day: 'numeric', month: 'short', year: 'numeric' })
const week = fmt({ weekday: 'short', day: 'numeric', month: 'short' })
const month = fmt({ month: 'long', year: 'numeric' })
export const formatDate = (d: string) => isNever(d) ? 'Never' : (d.slice(0, 4) === today().slice(0, 4) ? short : full).format(utc(d))
export const formatDay = (d: string) => week.format(utc(d))
export const formatMonth = (d: string) => month.format(utc(d))

export function relative(d: string | null | undefined): string {
  if (!d) return 'No date'
  if (isNever(d)) return 'Never expires'
  const n = daysUntil(d)
  if (n === 0) return 'Today'
  if (n === 1) return 'Tomorrow'
  if (n === -1) return 'Yesterday'
  const a = Math.abs(n)
  const text = a < 60 ? `${a} days` : a < 700 ? `${Math.round(a / 30.4)} months` : `${Math.round(a / 365)} years`
  return n > 0 ? `in ${text}` : `${text} ago`
}

/** Six-week grid for the month containing `d`. weekStart: 0 = Sunday. */
export function monthGrid(d: string, weekStart: number): string[] {
  const first = `${d.slice(0, 7)}-01`
  const shift = (new Date(utc(first)).getUTCDay() - weekStart + 7) % 7
  return Array.from({ length: 42 }, (_, i) => addDays(first, i - shift))
}
export function firstWeekday(): number {
  try {
    const l = new Intl.Locale(navigator.language) as Intl.Locale & { getWeekInfo?(): { firstDay: number }; weekInfo?: { firstDay: number } }
    return ((l.getWeekInfo?.() ?? l.weekInfo)?.firstDay ?? 7) % 7
  } catch { return 0 }
}
export function startOfWeek(d: string): string {
  return addDays(d, -((new Date(utc(d)).getUTCDay() - firstWeekday() + 7) % 7))
}
