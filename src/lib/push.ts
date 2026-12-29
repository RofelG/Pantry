import { request } from './api.ts'

export interface PushPrefs { time: string; expiry: boolean; missing: boolean; chores: boolean; tasks: boolean; batteries: boolean }
const KEY = 'pantry-push'

export const pushSupported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window

export function savedPrefs(): PushPrefs | null {
  try { return JSON.parse(localStorage.getItem(KEY) ?? 'null') } catch { return null }
}

export async function currentSubscription() {
  if (!pushSupported()) return null
  const registration = await navigator.serviceWorker.getRegistration()
  return (await registration?.pushManager.getSubscription()) ?? null
}

const bytes = (base64url: string) => Uint8Array.from(atob(base64url.replaceAll('-', '+').replaceAll('_', '/')), (c) => c.charCodeAt(0))

/** Must be called straight from a tap: browsers only ask for permission then. */
export async function enablePush(serverKey: string, prefs: PushPrefs) {
  if (await Notification.requestPermission() !== 'granted') {
    throw new Error('Notifications are blocked. Allow them for this app in your device settings, then try again.')
  }
  if (!await navigator.serviceWorker.getRegistration()) throw new Error('The app is not fully installed yet. Reload and try again.')
  const { pushManager } = await navigator.serviceWorker.ready
  const key = bytes(serverKey)
  let subscription = await pushManager.getSubscription()
  // A subscription made for an older server key can never be delivered to.
  const old = subscription?.options.applicationServerKey
  if (subscription && old && new Uint8Array(old).join() !== key.join()) {
    await subscription.unsubscribe()
    subscription = null
  }
  subscription ??= await pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key })
  await request('POST', '/api/push/subscribe', {
    subscription: subscription.toJSON(),
    prefs: { ...prefs, timezone: Intl.DateTimeFormat().resolvedOptions().timeZone },
  })
  localStorage.setItem(KEY, JSON.stringify(prefs))
}

export async function disablePush() {
  const subscription = await currentSubscription()
  localStorage.removeItem(KEY)
  if (!subscription) return
  try {
    await request('POST', '/api/push/unsubscribe', { endpoint: subscription.endpoint })
  } finally {
    await subscription.unsubscribe()
  }
}

export async function testPush() {
  const subscription = await currentSubscription()
  if (!subscription) throw new Error('Notifications are not on for this device.')
  await request('POST', '/api/push/test', { endpoint: subscription.endpoint })
}
