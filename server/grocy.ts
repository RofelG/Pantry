import type { Context } from 'hono'
import { config } from './config.ts'
import { isAllowed } from './allowlist.ts'

const TIMEOUT = 20_000
const FILE_TYPES = /^(image\/(jpeg|png|gif|webp|avif)|application\/pdf)\b/

export async function grocyFetch(path: string, init: RequestInit & { duplex?: 'half' } = {}) {
  return fetch(`${config.grocyUrl}/api${path}`, {
    ...init,
    headers: { accept: 'application/json', ...init.headers, 'GROCY-API-KEY': config.apiKey },
    // Never follow redirects: that could carry the API key to another host.
    redirect: 'manual',
    signal: AbortSignal.timeout(TIMEOUT),
  })
}

export async function grocyGet<T>(path: string): Promise<T> {
  const res = await grocyFetch(path)
  if (!res.ok) throw new Error(`Grocy answered ${res.status} for ${path}`)
  return res.json() as Promise<T>
}

export async function proxy(c: Context) {
  const url = new URL(c.req.url)
  const path = url.pathname.slice('/api/grocy'.length)
  if (!isAllowed(c.req.method, path)) return c.json({ error: 'This action is not available here.' }, 403)

  const isFile = path.startsWith('/files/')
  const hasBody = !['GET', 'HEAD', 'DELETE'].includes(c.req.method)
  let res: Response
  try {
    res = await grocyFetch(path + url.search, {
      method: c.req.method,
      body: hasBody ? await c.req.arrayBuffer() : undefined,
      headers: hasBody ? { 'content-type': isFile ? 'application/octet-stream' : 'application/json' } : {},
    })
  } catch (e) {
    console.error('Grocy request failed:', (e as Error).message)
    return c.json({ error: 'Grocy is not answering. Check that it is running.' }, 502)
  }

  if (res.status === 401) return c.json({ error: 'Grocy rejected the API key. Check GROCY_API_KEY on the server.' }, 502)
  if (res.status >= 300 && res.status < 400) return c.json({ error: 'Grocy redirected the request. Check GROCY_URL on the server.' }, 502)
  if (res.status === 204) return c.body(null, 204)

  const type = res.headers.get('content-type') ?? ''
  if (isFile && res.ok && c.req.method === 'GET') {
    // Serve only known-safe types, so an uploaded HTML or SVG file can never run here.
    if (!FILE_TYPES.test(type)) return c.json({ error: 'Unsupported file type.' }, 415)
    return new Response(res.body, { headers: { 'content-type': type, 'cache-control': 'private, max-age=604800' } })
  }
  const text = await res.text()
  if (!res.ok) {
    let message = `Grocy reported an error (${res.status}).`
    try { message = JSON.parse(text).error_message || message } catch { /* HTML error page */ }
    return c.json({ error: message }, res.status as 400)
  }
  c.header('Content-Type', 'application/json')
  return c.body(text || 'null')
}

/** Grocy's raw config can hold LDAP credentials, so only harmless keys go to the browser. */
export async function publicConfig() {
  const all = await grocyGet<Record<string, unknown>>('/system/config')
  return Object.fromEntries(Object.entries(all).filter(([k]) => k === 'CURRENCY' || k.startsWith('FEATURE_FLAG_')))
}
