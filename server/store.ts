import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import * as webpush from 'web-push'
import { config } from './config.ts'
import type { DigestPrefs } from './digest.ts'

export interface Subscription {
  endpoint: string
  keys: { p256dh: string; auth: string }
  prefs: DigestPrefs
  lastSent?: string
}

interface State {
  salt?: string
  passwordHash?: string
  /** SHA-256 of the session token -> expiry (ms). Raw tokens are never stored. */
  sessions: Record<string, number>
  vapid: { publicKey: string; privateKey: string }
  subscriptions: Subscription[]
}

const file = join(config.dataDir, 'state.json')
mkdirSync(config.dataDir, { recursive: true })

function load(): State {
  try {
    return JSON.parse(readFileSync(file, 'utf8'))
  } catch (e) {
    // Only a missing file means "first run". Anything else must not wipe saved state.
    if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw e
    return { sessions: {}, vapid: webpush.generateVAPIDKeys(), subscriptions: [] }
  }
}

export const state = load()

/** Writes to a temp file first so a crash cannot leave a half-written state file. */
export function save() {
  const tmp = `${file}.tmp`
  writeFileSync(tmp, JSON.stringify(state), { mode: 0o600 })
  renameSync(tmp, file)
}
