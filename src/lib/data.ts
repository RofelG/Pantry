import { MutationCache, onlineManager, QueryCache, QueryClient, useMutation, useQuery, type Mutation } from '@tanstack/react-query'
import { createAsyncStoragePersister } from '@tanstack/query-async-storage-persister'
import { del, get, set } from 'idb-keyval'
import { useEffect, useMemo } from 'react'
import { ApiError, grocy, request, where } from './api.ts'
import { toast } from '../ui/toast.ts'
import { nextPollDelay } from './pace.ts'
import { pickList } from './shopping.ts'
import type { AppConfig, Conversion, Location, LogRow, Named, Product, ShoppingItem, Unit } from './types.ts'

const WEEK = 7 * 86_400_000

// TanStack assumes it is online until told otherwise, which is wrong when the app is opened without a connection.
onlineManager.setEventListener((setOnline) => {
  if (typeof window === 'undefined') return
  const sync = () => setOnline(navigator.onLine !== false)
  sync()
  window.addEventListener('online', sync)
  window.addEventListener('offline', sync)
  return () => {
    window.removeEventListener('online', sync)
    window.removeEventListener('offline', sync)
  }
})

const isTickPending = (m: Mutation<any, any, any, any>) => m.options.mutationKey?.[0] === 'tick' && m.state.status === 'pending'

export const client = new QueryClient({
  queryCache: new QueryCache(),
  mutationCache: new MutationCache(),
  defaultOptions: {
    queries: {
      staleTime: 60_000, gcTime: WEEK,
      retry: (n, e) => n < 2 && !(e instanceof ApiError && e.status >= 400 && e.status < 500),
    },
    // By default only paused changes are saved; a tick waiting to be retried must survive closing the app too.
    dehydrate: { shouldDehydrateMutation: (m) => m.state.isPaused || isTickPending(m) },
  },
})

export const persister = createAsyncStoragePersister({
  storage: { getItem: async (k) => (await get<string>(k)) ?? null, setItem: (k, v) => set(k, v), removeItem: (k) => del(k) },
  key: 'pantry-cache',
})
export const CACHE_AGE = WEEK

/** Removes household data from this device. */
export async function forgetEverything() {
  client.clear()
  await persister.removeClient()
}

// ---- Reading ----------------------------------------------------------
export const refresh = () => client.invalidateQueries({ queryKey: ['g'] })

/** A list from the server does not know about ticks that are still on their way, so they are put back on top. */
export async function readG<T>(path: string): Promise<T> {
  const data = await grocy.get<T>(path)
  if (!/^\/objects\/shopping_list(\?|$)/.test(path)) return data
  const ticks = new Map(client.getMutationCache().getAll().filter(isTickPending).map((m) => {
    const { id, done } = m.state.variables as Tick
    return [id, done]
  }))
  return (data as ShoppingItem[]).map((x) => (ticks.has(x.id) ? { ...x, done: ticks.get(x.id)! } : x)) as T
}

export function useG<T>(path: string | null) {
  return useQuery({ queryKey: ['g', path], queryFn: () => readG<T>(path!), enabled: !!path })
}
export const useObjects = <T,>(entity: string, ...query: string[]) =>
  useG<T[]>(`/objects/${entity}${query.length ? where(...query) : ''}`)

/** The list picked on the Shopping page, kept on this device. Null when nothing is saved. */
export const savedListId = () => Number(localStorage.getItem('shoppingList')) || null
export const useShoppingListId = () => pickList(useObjects<Named>('shopping_lists').data, savedListId())

export const useConfig = () => useQuery({ queryKey: ['config'], queryFn: () => request<AppConfig>('GET', '/api/config') })
export function useFlag() {
  const { data } = useConfig()
  return (name: string) => {
    const v = data?.grocy[`FEATURE_FLAG_${name}`]
    return v !== false && v !== 'false' && v !== '0'
  }
}
export function useMoney() {
  const currency = String(useConfig().data?.grocy.CURRENCY ?? 'USD')
  return useMemo(() => {
    try {
      const f = new Intl.NumberFormat(undefined, { style: 'currency', currency })
      return (n: number) => f.format(n)
    } catch { return (n: number) => `${n.toFixed(2)} ${currency}` }
  }, [currency])
}
export const useSoonDays = () => Number(useG<{ stock_due_soon_days?: number }>('/user/settings').data?.stock_due_soon_days ?? 5)

const byId = <T extends { id: number }>(list?: T[]) => new Map(list?.map((x) => [x.id, x]))
export function useMaster() {
  const products = useObjects<Product>('products').data
  const units = useObjects<Unit>('quantity_units').data
  const locations = useObjects<Location>('locations').data
  const groups = useObjects<Named>('product_groups').data
  const stores = useObjects<Named>('shopping_locations').data
  return useMemo(() => ({
    products: byId(products), units: byId(units), locations: byId(locations), groups: byId(groups), stores: byId(stores),
  }), [products, units, locations, groups, stores])
}
export const active = <T extends { active?: 0 | 1; name: string }>(m: Map<number, T>) =>
  [...m.values()].filter((x) => x.active !== 0).sort((a, b) => a.name.localeCompare(b.name))

const number = new Intl.NumberFormat(undefined, { maximumFractionDigits: 3 })
export const num = (n: number) => number.format(n)
export function qty(n: number, unit?: Unit) {
  if (!unit) return num(n)
  return `${num(n)} ${n === 1 ? unit.name : unit.name_plural || unit.name}`
}

/** Unit conversions for the given products, already resolved by Grocy. */
export function useConversions(ids: number[]) {
  const list = [...new Set(ids)].sort((a, b) => a - b)
  const { data } = useG<Conversion[]>(list.length ? `/objects/quantity_unit_conversions_resolved${where(`product_id§^(${list.join('|')})$`)}` : null)
  return useMemo(() => ({
    /** Multiply an amount in `from` by this to get `to`. Null when no conversion exists. */
    factor(productId: number, from: number, to: number): number | null {
      if (from === to) return 1
      return data?.find((c) => c.product_id === productId && c.from_qu_id === from && c.to_qu_id === to)?.factor ?? null
    },
    unitIds: (productId: number, stockUnit: number) =>
      [...new Set([stockUnit, ...(data ?? []).filter((c) => c.product_id === productId && c.to_qu_id === stockUnit).map((c) => c.from_qu_id)])],
  }), [data])
}

/**
 * Grocy exposes a tiny "last change" value. Watching it keeps every open screen current.
 * Kept out of the query cache on purpose: a poll that stores nothing new must not rewrite the saved cache.
 */
export function useLiveSync() {
  useEffect(() => {
    let last: string | undefined
    let timer: ReturnType<typeof setTimeout> | undefined
    let busy = false
    let stopped = false
    let lastCheck = 0
    let lastActivity = Date.now()

    const usable = () => !document.hidden && navigator.onLine !== false

    const schedule = () => {
      clearTimeout(timer)
      if (stopped || !usable()) return
      timer = setTimeout(() => void check(), nextPollDelay(Date.now() - lastActivity))
    }

    const check = async () => {
      clearTimeout(timer)
      if (stopped || busy || !usable()) return
      busy = true
      lastCheck = Date.now()
      try {
        const { changed_time } = await grocy.get<{ changed_time: string }>('/system/db-changed-time')
        if (stopped) return
        if (last !== undefined && last !== changed_time) {
          lastActivity = Date.now()
          refresh()
        }
        last = changed_time
      } catch {
        // Ignored: the next check asks again.
      } finally {
        busy = false
      }
      schedule()
    }

    // Someone using the app is the cue to check soon, but a check that is recent enough can wait for the timer.
    const touch = () => {
      lastActivity = Date.now()
      if (Date.now() - lastCheck > 15_000) void check()
    }
    const visibility = () => {
      if (document.hidden) {
        clearTimeout(timer)
        return
      }
      lastActivity = Date.now()
      void check()
    }
    const online = () => void check()
    const passive = { passive: true }

    window.addEventListener('pointerdown', touch, passive)
    window.addEventListener('keydown', touch, passive)
    window.addEventListener('online', online)
    document.addEventListener('visibilitychange', visibility)
    void check()

    return () => {
      stopped = true
      clearTimeout(timer)
      window.removeEventListener('pointerdown', touch)
      window.removeEventListener('keydown', touch)
      window.removeEventListener('online', online)
      document.removeEventListener('visibilitychange', visibility)
    }
  }, [])
}

// ---- Changing ---------------------------------------------------------
type Done<T> = string | ((r: T) => { text: string; undo?: () => Promise<unknown> })

/** Runs a change, refreshes the screens and reports the outcome. Resolves to false on failure. */
export async function act<T>(run: () => Promise<T>, done?: Done<T>): Promise<boolean> {
  try {
    const result = await run()
    void refresh()
    const d = typeof done === 'function' ? done(result) : done ? { text: done } : null
    if (d) toast(d.text, { undo: 'undo' in d && d.undo ? () => void act(d.undo!, 'Undone') : undefined })
    return true
  } catch (e) {
    toast(e instanceof Error ? e.message : 'That did not work.', { error: true })
    return false
  }
}
export const undoStock = (rows: LogRow[]) => rows?.[0] ? () => grocy.post(`/stock/transactions/${rows[0].transaction_id}/undo`) : undefined

// Ticking works offline: it is queued, saved on the device and sent when the connection returns.
type Tick = { id: number; done: 0 | 1 }
const LIST = ['g', '/objects/shopping_list']
client.setMutationDefaults(['tick'], {
  mutationFn: ({ id, done }: Tick) => grocy.put(`/objects/shopping_list/${id}`, { done }),
  onMutate: async ({ id, done }: Tick) => {
    await client.cancelQueries({ queryKey: LIST })
    client.setQueryData<ShoppingItem[]>(LIST, (l) => l?.map((x) => (x.id === id ? { ...x, done } : x)))
  },
  // Weak reception must not lose a tick. A refusal from the server (4xx) will not change by asking again.
  retry: (n, e) => n < 200 && !(e instanceof ApiError && e.status >= 400 && e.status < 500),
  retryDelay: (n) => Math.min(1000 * 2 ** n, 30_000),
  onError: (e: Error) => toast(e.message, { error: true }),
  // Not returned: the tick must count as finished before the fresh list arrives, or a refused one would stay ticked.
  onSettled: () => { if (client.isMutating({ mutationKey: ['tick'] }) <= 1) void client.invalidateQueries({ queryKey: LIST }) },
  scope: { id: 'tick' },
})
export const useTick = () => useMutation<unknown, Error, Tick>({ mutationKey: ['tick'] })

/** Sends ticks saved by an earlier visit. resumePausedMutations would skip, and then queue behind, one saved mid-retry. */
export function resumeTicks() {
  for (const m of client.getMutationCache().getAll().filter(isTickPending)) void m.continue().catch(() => {})
}
