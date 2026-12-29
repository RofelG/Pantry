import { serve } from '@hono/node-server'
import { serveStatic } from '@hono/node-server/serve-static'
import { Hono } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import { compress } from 'hono/compress'
import { config } from './config.ts'
import { login, logout, requireAppHeader, requireSession } from './auth.ts'
import { proxy, publicConfig } from './grocy.ts'
import { sendTest, startReminders, subscribe, unsubscribe } from './push.ts'
import { state } from './store.ts'

const app = new Hono()

const CSP = [
  "default-src 'none'", "script-src 'self' 'wasm-unsafe-eval'", "style-src 'self'", "img-src 'self' blob: data:",
  "font-src 'self'", "connect-src 'self'", "media-src 'self' blob:", "worker-src 'self'", "manifest-src 'self'",
  "base-uri 'none'", "form-action 'self'", "frame-ancestors 'none'",
].join('; ')

app.use(async (c, next) => {
  await next()
  c.header('Content-Security-Policy', CSP)
  c.header('X-Content-Type-Options', 'nosniff')
  c.header('Referrer-Policy', 'no-referrer')
  c.header('Permissions-Policy', 'camera=(self), microphone=(), geolocation=()')
  c.header('Cross-Origin-Opener-Policy', 'same-origin')
  if (!config.insecureCookie) c.header('Strict-Transport-Security', 'max-age=31536000')
})
app.use(compress())

// The app shell, worker and manifest must be rechecked, or an old release lingers in caches.
app.use(async (c, next) => {
  await next()
  const html = c.res.headers.get('content-type')?.startsWith('text/html')
  if (html || c.req.path === '/sw.js' || c.req.path === '/manifest.webmanifest') c.header('Cache-Control', 'no-cache')
})

app.get('/healthz', (c) => c.text('ok'))

app.use('/api/*', async (c, next) => {
  await next()
  if (!c.res.headers.has('Cache-Control')) c.header('Cache-Control', 'no-store')
})
app.use('/api/*', requireAppHeader)
app.use('/api/*', bodyLimit({ maxSize: 8 * 1024 * 1024, onError: (c) => c.json({ error: 'That file is too large (8 MB at most).' }, 413) }))
app.post('/api/login', login)
app.use('/api/*', requireSession)
app.post('/api/logout', (c) => logout(c, false))
app.post('/api/logout-all', (c) => logout(c, true))
app.get('/api/config', async (c) =>
  c.json({ grocy: await publicConfig(), grocyUrl: config.grocyUrl, pushKey: state.vapid.publicKey }))
app.post('/api/push/subscribe', subscribe)
app.post('/api/push/unsubscribe', unsubscribe)
app.post('/api/push/test', sendTest)
app.all('/api/grocy/*', proxy)
app.all('/api/*', (c) => c.json({ error: 'Not found.' }, 404))

app.use('/assets/*', async (c, next) => {
  await next()
  // File names contain a content hash, so they never change.
  if (c.res.ok) c.header('Cache-Control', 'public, max-age=31536000, immutable')
})
app.use(serveStatic({ root: './dist' }))
app.get('/assets/*', (c) => c.notFound())
app.get('*', serveStatic({ path: './dist/index.html' }))

app.onError((e, c) => {
  console.error(e)
  return c.json({ error: 'Something went wrong on the server.' }, 500)
})

serve({ fetch: app.fetch, port: config.port }, () => console.log(`Listening on port ${config.port}`))
startReminders()
for (const s of ['SIGTERM', 'SIGINT'] as const) process.on(s, () => process.exit(0))
