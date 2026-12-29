import { dehydrate, hydrate, MutationObserver, onlineManager } from '@tanstack/react-query'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ShoppingItem } from '../src/lib/types.ts'

const toast = vi.fn()
vi.mock('../src/ui/toast.ts', () => ({ toast }))

const LIST = '/objects/shopping_list'
const network = { onLine: true }
let page: EventTarget
let answers: (number | 'drop')[] = []
let puts: string[] = []

/** A fresh start of the app: new modules and a new client, as after closing it. */
async function start() {
  vi.resetModules()
  page = new EventTarget()
  vi.stubGlobal('window', page)
  const data = await import('../src/lib/data.ts')
  data.client.mount()
  return data
}
type App = Awaited<ReturnType<typeof start>>

const tick = (app: App, id: number) => void new MutationObserver<unknown, Error, { id: number; done: 0 | 1 }>(app.client, { mutationKey: ['tick'] }).mutate({ id, done: 1 }).catch(() => {})
const save = (app: App) => JSON.parse(JSON.stringify(dehydrate(app.client))) as ReturnType<typeof dehydrate>
const read = (app: App) => app.readG<ShoppingItem[]>(LIST)
const wait = (ms = 0) => vi.advanceTimersByTimeAsync(ms)
const connect = (onLine: boolean) => {
  network.onLine = onLine
  page.dispatchEvent(new Event(onLine ? 'online' : 'offline'))
}
function close(app: App) {
  app.client.unmount()
  app.client.clear()
}

beforeEach(() => {
  vi.useFakeTimers()
  vi.stubGlobal('navigator', network)
  network.onLine = true
  answers = []
  puts = []
  toast.mockClear()
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    if (init.method === 'GET') return new Response(JSON.stringify([{ id: 1, done: 0 }, { id: 2, done: 0 }]))
    const answer = answers.shift() ?? 200
    if (answer === 'drop' || !network.onLine) throw new TypeError('network')
    if (answer === 200) puts.push(url)
    return new Response('', { status: answer })
  })
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('ticking with a poor connection', () => {
  it('knows it is offline from the start, and keeps the tick through a restart', async () => {
    network.onLine = false
    const first = await start()
    expect(onlineManager.isOnline()).toBe(false)
    tick(first, 1)
    tick(first, 2)
    await wait()
    const saved = save(first)
    expect(saved.mutations).toHaveLength(2)
    close(first)

    const second = await start()
    hydrate(second.client, saved)
    second.resumeTicks()
    await wait()
    expect(puts).toEqual([])
    expect((await read(second)).map((x) => x.done)).toEqual([1, 1])
    connect(true)
    await wait(100)
    expect(puts).toEqual([`/api/grocy${LIST}/1`, `/api/grocy${LIST}/2`])
    expect(toast).not.toHaveBeenCalled()
    close(second)
  })

  it('retries dropped requests and server errors without complaining', async () => {
    const app = await start()
    answers = ['drop', 503, 'drop', 500]
    tick(app, 1)
    await wait(60_000)
    expect(puts).toHaveLength(1)
    expect(toast).not.toHaveBeenCalled()
    expect((await read(app))[0].done).toBe(0)
    close(app)
  })

  it('saves a tick that is waiting to be retried, and sends it and the next one after a restart', async () => {
    const first = await start()
    answers = ['drop']
    tick(first, 1)
    await wait()
    tick(first, 2)
    await wait()
    const saved = save(first)
    expect(saved.mutations.map((m) => m.state.isPaused)).toEqual([false, true])
    expect((await read(first)).map((x) => x.done)).toEqual([1, 1])
    connect(false)
    close(first)
    await wait(60_000)
    puts = []

    network.onLine = true
    const second = await start()
    hydrate(second.client, saved)
    second.resumeTicks()
    await wait(100)
    expect(puts).toEqual([`/api/grocy${LIST}/1`, `/api/grocy${LIST}/2`])
    close(second)
  })

  it('gives up at once when the server refuses, and shows what the server has', async () => {
    const app = await start()
    await app.client.fetchQuery({ queryKey: ['g', LIST], queryFn: () => read(app) })
    answers = [400]
    tick(app, 1)
    await wait(100)
    expect(toast).toHaveBeenCalledTimes(1)
    expect(app.client.getMutationCache().getAll()[0].state.status).toBe('error')
    expect((await read(app))[0].done).toBe(0)
    close(app)
  })
})
