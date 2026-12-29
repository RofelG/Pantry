import { createHash, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto'
import type { Context, MiddlewareHandler } from 'hono'
import { deleteCookie, getCookie, setCookie } from 'hono/cookie'
import { getConnInfo } from '@hono/node-server/conninfo'
import { config } from './config.ts'
import { save, state } from './store.ts'
import { Limiter } from './limiter.ts'

const DAY = 86_400_000
const SESSION_MS = 30 * DAY
// The __Host- prefix makes browsers refuse the cookie unless it is Secure and host-only.
const COOKIE = config.insecureCookie ? 'pantry_session' : '__Host-pantry_session'
const sha = (s: string) => createHash('sha256').update(s).digest('hex')

// Changing APP_PASSWORD signs every device out.
state.salt ??= randomBytes(16).toString('hex')
const passwordHash = scryptSync(config.password, state.salt, 32)
if (state.passwordHash !== passwordHash.toString('hex')) {
  state.passwordHash = passwordHash.toString('hex')
  state.sessions = {}
  state.subscriptions = []
}
save()

const limiter = new Limiter(5, 15 * 60_000)

function clientIp(c: Context): string {
  const forwarded = config.clientIpHeader && c.req.header(config.clientIpHeader)
  return forwarded || getConnInfo(c).remote.address || 'unknown'
}

function writeCookie(c: Context, token: string) {
  setCookie(c, COOKIE, token, {
    httpOnly: true, secure: !config.insecureCookie, sameSite: 'Strict', path: '/', maxAge: SESSION_MS / 1000,
  })
}

export async function login(c: Context) {
  const ip = clientIp(c)
  const wait = limiter.retryAfter(ip)
  if (wait) {
    c.header('Retry-After', String(wait))
    return c.json({ error: `Too many attempts. Try again in ${Math.ceil(wait / 60)} minutes.` }, 429)
  }
  const body = await c.req.json<{ password?: unknown } | null>().catch(() => null)
  const given = typeof body?.password === 'string' ? body.password.slice(0, 500) : ''
  // Count before the check, so parallel guesses cannot slip past the limit.
  limiter.fail(ip)
  if (!timingSafeEqual(scryptSync(given, state.salt!, 32), passwordHash)) {
    return c.json({ error: 'That password is not right.' }, 401)
  }
  limiter.reset(ip)
  const now = Date.now()
  for (const [k, exp] of Object.entries(state.sessions)) if (exp < now) delete state.sessions[k]
  const token = randomBytes(32).toString('base64url')
  state.sessions[sha(token)] = now + SESSION_MS
  save()
  writeCookie(c, token)
  return c.json({ ok: true })
}

export function logout(c: Context, everywhere: boolean) {
  if (everywhere) {
    state.sessions = {}
    // A lost phone must stop receiving reminders too.
    state.subscriptions = []
  } else delete state.sessions[sha(getCookie(c, COOKIE) ?? '')]
  save()
  deleteCookie(c, COOKIE, { path: '/', secure: !config.insecureCookie })
  return c.json({ ok: true })
}

export const requireSession: MiddlewareHandler = async (c, next) => {
  const token = getCookie(c, COOKIE)
  const key = token && sha(token)
  const expires = key ? state.sessions[key] : undefined
  if (!key || !expires || expires < Date.now()) return c.json({ error: 'Please sign in.' }, 401)
  // Sliding expiry, written at most once a day.
  if (expires - Date.now() < SESSION_MS - DAY) {
    state.sessions[key] = Date.now() + SESSION_MS
    save()
    writeCookie(c, token)
  }
  await next()
}

/** Browsers cannot add this header cross-site without CORS, which this server never grants. */
export const requireAppHeader: MiddlewareHandler = async (c, next) => {
  if (!['GET', 'HEAD'].includes(c.req.method) && c.req.header('x-pantry') !== '1') {
    return c.json({ error: 'Request blocked.' }, 403)
  }
  await next()
}
