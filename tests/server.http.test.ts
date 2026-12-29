import { spawn, type ChildProcess } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { once } from 'node:events'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

const apiKey = randomBytes(24).toString('hex')
const password = randomBytes(18).toString('base64url')
const entry = fileURLToPath(new URL('../server/index.ts', import.meta.url))

const upstream: { url: string; key: string | string[] | undefined }[] = []
const fakeGrocy = createServer((req, res) => {
  upstream.push({ url: req.url!, key: req.headers['grocy-api-key'] })
  if (req.url === '/api/objects/products') return res.writeHead(302, { location: '/api/redirected' }).end()
  const body = req.url === '/api/system/config'
    ? { CURRENCY: 'CAD', FEATURE_FLAG_CHORES: true, LDAP_BIND_PW: 'private', BASE_URL: 'private' }
    : []
  res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(body))
})

let dir = ''
let port = 0
let grocyUrl = ''
let app: ChildProcess | undefined

const listen = async (server: ReturnType<typeof createServer>) => {
  await once(server.listen(0, '127.0.0.1'), 'listening')
  return (server.address() as AddressInfo).port
}

async function start(appPassword = password) {
  const env: NodeJS.ProcessEnv = {
    ...process.env, GROCY_URL: grocyUrl, GROCY_API_KEY: apiKey, APP_PASSWORD: appPassword,
    PORT: String(port), DATA_DIR: join(dir, 'data'), PUBLIC_URL: 'https://pantry.test',
  }
  for (const k of ['GROCY_URL_FILE', 'GROCY_API_KEY_FILE', 'APP_PASSWORD_FILE', 'CLIENT_IP_HEADER', 'ALLOW_INSECURE_COOKIE']) delete env[k]
  const child = spawn(process.execPath, [entry], { cwd: dir, env })
  app = child
  let log = ''
  await new Promise<void>((resolve, reject) => {
    child.stderr.on('data', (d) => (log += d))
    child.stdout.on('data', (d) => String(d).includes('Listening') && resolve())
    child.once('exit', () => reject(new Error(`The server stopped: ${log}`)))
  })
}

async function stop() {
  if (!app || app.exitCode !== null || app.signalCode) return
  const gone = once(app, 'exit')
  app.kill()
  await gone
}

const call = (path: string, init: { method?: string; cookie?: string; body?: unknown; header?: boolean } = {}) =>
  fetch(`http://127.0.0.1:${port}${path}`, {
    method: init.method,
    headers: {
      ...(init.header !== false && { 'x-pantry': '1' }),
      ...(init.cookie && { cookie: init.cookie }),
      ...(init.body !== undefined && { 'content-type': 'application/json' }),
    },
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
  })
const login = (given = password) => call('/api/login', { method: 'POST', body: { password: given } })
const session = async () => (await login()).headers.get('set-cookie')!.split(';')[0]
const status = async (cookie: string) => (await call('/api/config', { cookie })).status
const subscriptions = () => JSON.parse(readFileSync(join(dir, 'data', 'state.json'), 'utf8')).subscriptions

beforeAll(async () => {
  dir = mkdtempSync(join(tmpdir(), 'pantry-test-'))
  mkdirSync(join(dir, 'dist', 'assets'), { recursive: true })
  writeFileSync(join(dir, 'dist', 'index.html'), '<!doctype html><title>Pantry</title>')
  writeFileSync(join(dir, 'dist', 'sw.js'), '')
  writeFileSync(join(dir, 'dist', 'manifest.webmanifest'), '{}')
  writeFileSync(join(dir, 'dist', 'assets', 'app.js'), '')
  grocyUrl = `http://127.0.0.1:${await listen(fakeGrocy)}`
  const probe = createServer()
  port = await listen(probe)
  await new Promise((r) => probe.close(r))
  await start()
}, 10_000)

afterAll(async () => {
  await stop()
  fakeGrocy.closeAllConnections()
  fakeGrocy.close()
  rmSync(dir, { recursive: true, force: true })
})

describe('server over HTTP', { timeout: 15_000 }, () => {
  it('answers the health check with security headers', async () => {
    const res = await call('/healthz')
    expect(res.status).toBe(200)
    expect(res.headers.get('content-security-policy')).toContain("default-src 'none'")
    expect(res.headers.get('x-content-type-options')).toBe('nosniff')
    expect(res.headers.get('referrer-policy')).toBe('no-referrer')
    expect(res.headers.get('permissions-policy')).toContain('camera=(self)')
    expect(res.headers.get('cross-origin-opener-policy')).toBe('same-origin')
    expect(res.headers.get('strict-transport-security')).toContain('max-age=')
  })

  it('caches only hashed assets for good', async () => {
    for (const path of ['/', '/index.html', '/stock/1', '/sw.js', '/manifest.webmanifest']) {
      expect((await call(path)).headers.get('cache-control'), path).toBe('no-cache')
    }
    expect((await call('/assets/app.js')).headers.get('cache-control')).toContain('immutable')
    const missing = await call('/assets/gone.js')
    expect(missing.status).toBe(404)
    expect(missing.headers.get('cache-control') ?? '').not.toContain('immutable')
  })

  it('refuses requests without a session or the app header', async () => {
    for (const path of ['/api/config', '/api/grocy/stock']) expect((await call(path)).status).toBe(401)
    expect((await call('/api/login', { method: 'POST', header: false, body: { password } })).status).toBe(403)
    expect((await call('/api/logout', { method: 'POST', header: false })).status).toBe(403)
    expect(upstream).toHaveLength(0)
  })

  it('sets a locked-down session cookie', async () => {
    const res = await login()
    expect(res.status).toBe(200)
    const cookie = res.headers.get('set-cookie')!
    expect(cookie).toMatch(/^__Host-pantry_session=/)
    for (const flag of ['HttpOnly', 'SameSite=Strict', 'Secure', 'Path=/']) expect(cookie).toContain(flag)
  })

  it('adds the API key upstream and never hands it out', async () => {
    const cookie = await session()
    const res = await call('/api/grocy/stock', { cookie })
    expect(res.status).toBe(200)
    expect(upstream.at(-1)).toEqual({ url: '/api/stock', key: apiKey })
    expect(JSON.stringify([...res.headers]) + await res.text()).not.toContain(apiKey)
  })

  it('never forwards a call that is not allowed', async () => {
    const cookie = await session()
    const before = upstream.length
    expect((await call('/api/grocy/objects/api_keys', { cookie })).status).toBe(403)
    expect(upstream).toHaveLength(before)
  })

  it('does not follow a redirect from Grocy', async () => {
    const cookie = await session()
    expect((await call('/api/grocy/objects/products', { cookie })).status).toBe(502)
    expect(upstream.map((r) => r.url)).not.toContain('/api/redirected')
  })

  it('exposes only harmless Grocy settings', async () => {
    const res = await call('/api/config', { cookie: await session() })
    expect((await res.json()).grocy).toEqual({ CURRENCY: 'CAD', FEATURE_FLAG_CHORES: true })
  })

  it('signs out one device, or all of them with their notifications', async () => {
    const [one, two, three] = [await session(), await session(), await session()]
    const subscribed = await call('/api/push/subscribe', {
      method: 'POST', cookie: two,
      body: {
        subscription: { endpoint: 'https://fcm.googleapis.com/fcm/send/test', keys: { p256dh: 'k', auth: 'a' } },
        prefs: { time: '07:00', timezone: 'UTC', expiry: true },
      },
    })
    expect(subscribed.status).toBe(200)

    await call('/api/logout', { method: 'POST', cookie: one })
    expect(await status(one)).toBe(401)
    expect(await status(two)).toBe(200)
    expect(subscriptions()).toHaveLength(1)

    await call('/api/logout-all', { method: 'POST', cookie: two })
    expect(await status(two)).toBe(401)
    expect(await status(three)).toBe(401)
    expect(subscriptions()).toHaveLength(0)
  })

  it('limits password guessing', async () => {
    for (let i = 0; i < 5; i++) expect((await login('not-the-password')).status).toBe(401)
    expect((await login('not-the-password')).status).toBe(429)
    expect((await login()).status).toBe(429)
  })

  it('keeps sessions across a restart, until the password changes', async () => {
    await stop()
    await start()
    const cookie = await session()
    await stop()
    await start()
    expect(await status(cookie)).toBe(200)
    await stop()
    await start(randomBytes(18).toString('base64url'))
    expect(await status(cookie)).toBe(401)
  })
})
