import * as webpush from 'web-push'
import type { Context } from 'hono'
import { config } from './config.ts'
import { save, state, type Subscription } from './store.ts'
import { buildDigest, isDue, localNow, type DigestData, type DigestPrefs } from './digest.ts'
import { grocyGet } from './grocy.ts'

webpush.setVapidDetails(
  config.publicUrl.startsWith('https://') ? config.publicUrl : 'mailto:admin@example.com',
  state.vapid.publicKey, state.vapid.privateKey,
)

interface PushBody {
  endpoint?: string
  prefs?: Record<string, unknown>
  subscription?: { endpoint?: unknown; keys?: { p256dh?: unknown; auth?: unknown } }
}

// The server POSTs to subscription URLs, so accept only real browser push services.
const PUSH_HOSTS = [/^fcm\.googleapis\.com$/, /\.push\.services\.mozilla\.com$/, /\.push\.apple\.com$/, /\.notify\.windows\.com$/]

export function isPushEndpoint(value: unknown): value is string {
  try {
    const u = new URL(String(value))
    return u.protocol === 'https:' && !u.port && PUSH_HOSTS.some((h) => h.test(u.hostname))
  } catch { return false }
}

function parsePrefs(p: Record<string, unknown> | undefined): DigestPrefs | null {
  if (!p || typeof p.time !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(p.time)) return null
  try { localNow(String(p.timezone)) } catch { return null }
  return {
    time: p.time, timezone: String(p.timezone),
    expiry: !!p.expiry, missing: !!p.missing, chores: !!p.chores, tasks: !!p.tasks, batteries: !!p.batteries,
  }
}

export async function subscribe(c: Context) {
  const body = await c.req.json<PushBody | null>().catch(() => null)
  const prefs = parsePrefs(body?.prefs)
  const s = body?.subscription
  if (!prefs || !s || !isPushEndpoint(s.endpoint) || typeof s.keys?.p256dh !== 'string' || typeof s.keys?.auth !== 'string') {
    return c.json({ error: 'These notification settings are not valid.' }, 400)
  }
  const old = state.subscriptions.find((x) => x.endpoint === s.endpoint)
  // If today's time has already passed, start tomorrow instead of firing at once.
  const now = localNow(prefs.timezone)
  const lastSent = now.time >= prefs.time ? now.date : old?.lastSent === now.date && old.prefs.time === prefs.time ? now.date : undefined
  state.subscriptions = state.subscriptions.filter((x) => x.endpoint !== s.endpoint)
  if (state.subscriptions.length >= 50) return c.json({ error: 'Too many devices are subscribed.' }, 400)
  state.subscriptions.push({ endpoint: s.endpoint, keys: { p256dh: s.keys.p256dh, auth: s.keys.auth }, prefs, lastSent })
  save()
  return c.json({ ok: true })
}

export async function unsubscribe(c: Context) {
  const body = await c.req.json<PushBody | null>().catch(() => null)
  state.subscriptions = state.subscriptions.filter((x) => x.endpoint !== body?.endpoint)
  save()
  return c.json({ ok: true })
}

export async function sendTest(c: Context) {
  const body = await c.req.json<PushBody | null>().catch(() => null)
  const sub = state.subscriptions.find((x) => x.endpoint === body?.endpoint)
  if (!sub) return c.json({ error: 'This device is not subscribed.' }, 404)
  const digest = buildDigest(await collect(sub.prefs.timezone), sub.prefs)
  const ok = await send(sub, digest ?? { title: 'Notifications work', body: 'Nothing needs your attention today.' })
  return ok ? c.json({ ok: true }) : c.json({ error: 'The push service refused the message.' }, 502)
}

async function send(sub: Subscription, message: { title: string; body: string }): Promise<boolean> {
  try {
    await webpush.sendNotification({ endpoint: sub.endpoint, keys: sub.keys }, JSON.stringify(message), { TTL: 6 * 3600, timeout: 15_000 })
    return true
  } catch (e) {
    const status = (e as { statusCode?: number }).statusCode
    console.error('Push failed:', status ?? (e as Error).message)
    // 404 and 410 mean the browser dropped this subscription for good.
    if (status === 404 || status === 410) state.subscriptions = state.subscriptions.filter((x) => x !== sub)
    return false
  }
}

export async function collect(timezone: string): Promise<DigestData> {
  type Named = { product: { name: string } }
  const today = localNow(timezone).date
  const settings = await grocyGet<{ stock_due_soon_days?: number }>('/user/settings')
  const [v, chores, tasks, batteries] = await Promise.all([
    grocyGet<Record<'due_products' | 'overdue_products' | 'expired_products' | 'missing_products', Named[]>>(
      `/stock/volatile?due_soon_days=${Number(settings.stock_due_soon_days ?? 5)}`),
    grocyGet<{ chore_name: string; next_estimated_execution_time: string | null }[]>('/chores'),
    grocyGet<{ name: string; due_date: string | null }[]>('/tasks'),
    grocyGet<{ battery: { name: string }; next_estimated_charge_time: string | null }[]>('/batteries'),
  ])
  const due = (d: string | null) => !!d && d.slice(0, 10) <= today
  const expired = [...v.expired_products, ...v.overdue_products].map((x) => x.product.name)
  return {
    expired,
    dueSoon: v.due_products.map((x) => x.product.name).filter((n) => !expired.includes(n)),
    missing: v.missing_products.map((x) => x.product.name),
    chores: chores.filter((x) => due(x.next_estimated_execution_time)).map((x) => x.chore_name),
    tasks: tasks.filter((x) => due(x.due_date)).map((x) => x.name),
    batteries: batteries.filter((x) => due(x.next_estimated_charge_time)).map((x) => x.battery.name),
  }
}

let running = false
async function tick() {
  if (running) return
  running = true
  try {
    for (const sub of state.subscriptions.filter((s) => isDue(s.prefs, s.lastSent))) {
      const digest = buildDigest(await collect(sub.prefs.timezone), sub.prefs)
      // Mark first: a missed reminder is better than one repeated every minute.
      sub.lastSent = localNow(sub.prefs.timezone).date
      if (digest) await send(sub, digest)
      save()
    }
  } catch (e) {
    console.error('Reminder check failed, will retry:', (e as Error).message)
  } finally { running = false }
}

export const startReminders = () => setInterval(tick, 60_000).unref()
