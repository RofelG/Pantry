# Architecture

How Pantry is built, and why. For how it should look and behave, see [DESIGN.md](DESIGN.md). For installing it,
see the [README](../README.md).

## Overview

Pantry is a web app plus a small server that sits in front of an existing Grocy. Grocy stays the only place
where household data is stored.

```mermaid
flowchart LR
  subgraph Device
    UI["React app"]
    SW["Service worker"]
    IDB[("IndexedDB<br/>saved copy, 1 week")]
  end
  subgraph Container["Pantry container"]
    API["Node server<br/>session, allowlist, reminders"]
    State[("/data/state.json")]
  end
  Grocy["Grocy REST API"]
  Push["Browser push service"]

  UI <--> IDB
  SW -->|app files| UI
  UI -->|"session cookie, /api"| API
  API -->|API key| Grocy
  API <--> State
  API -->|daily reminder| Push --> SW
```

| Part | Technology | Where |
| --- | --- | --- |
| Server | Node 24, Hono, web-push | `server/` |
| App | React 19, React Router, TanStack Query | `src/` |
| Build | Vite, TypeScript (type checking only) | `vite.config.ts` |
| Tests | Vitest | `tests/` |
| Packaging | Multi-stage Docker image | `Dockerfile` |

Node runs the server's TypeScript directly by stripping the types, so the server has no build step.
That is why `erasableSyntaxOnly` is on: enums, namespaces and constructor parameter properties are not available.

## Why there is a server at all

A Grocy API key gives broad access to the household's data and cannot be limited to a few actions. If the browser
held it, any script flaw or lost phone would expose it. So the server keeps the key, and a device only gets a
session that can be revoked. The server also has to be awake to send reminders when no app is open.

The server deliberately does little else. It has no database and does not reshape Grocy's data; rules about
stock, units and dates live in the app or in Grocy.

## Server

| File | Job |
| --- | --- |
| `config.ts` | Reads settings, or files named by `*_FILE`. Refuses to start if one is missing or the password is too short. |
| `index.ts` | Routes, security headers, caching rules, static files. |
| `auth.ts`, `limiter.ts` | Sign-in, sessions and the sign-in limit. |
| `allowlist.ts` | Which Grocy calls are allowed. |
| `grocy.ts` | Calls Grocy, and proxies allowed requests. |
| `push.ts`, `digest.ts` | Subscriptions and the daily reminder. `digest.ts` has no I/O. |
| `store.ts` | Loads and saves `state.json`. |

### Path of a request

1. Security headers are set on every response.
2. Under `/api`, anything other than GET or HEAD must carry `x-pantry: 1`.
3. Bodies over 8 MB are refused.
4. Everything except `/api/login` needs a valid session.
5. `/api/grocy/*` is checked against the allowlist, then sent to Grocy with the API key.
6. Grocy's errors come back as `{ "error": "..." }`, which the app can show as they are.

| Route | Purpose |
| --- | --- |
| `GET /healthz` | Container health check. It does not contact Grocy. |
| `POST /api/login`, `/api/logout`, `/api/logout-all` | Sessions |
| `GET /api/config` | Currency, feature flags, Grocy's address and the public push key |
| `POST /api/push/subscribe`, `/unsubscribe`, `/test` | Reminders for one device |
| `ALL /api/grocy/*` | Allowed Grocy calls |

### Saved state

`state.json` holds the password hash and salt, hashed session tokens with their expiry, the push (VAPID) keys,
and push subscriptions with their preferences. It is written to a temporary file and then renamed, so a crash
cannot leave half a file. A damaged file stops the server instead of being silently replaced.

Because this is one file held in memory, **run only one copy of the server**. Losing the file signs everyone
out and turns off reminders, but loses no household data.

### Reminders

Once a minute the server looks for devices whose chosen time has passed in their own timezone and that have not
had a reminder today. It gathers the data and sends one summary, or nothing if there is nothing to report. The
day is marked before sending, because a missed reminder is better than one repeated every minute.
Subscriptions the push service reports as gone (404 or 410) are removed.

## App

| Folder | Holds |
| --- | --- |
| `src/pages/` | One file per screen. All but Home are loaded on demand. |
| `src/ui/` | Shared components: sheets, wizards, the date picker, the scanner view |
| `src/lib/` | Data access and rules. `stock.ts`, `dates.ts`, `mealNeeds.ts` and `urgency.ts` are plain logic. |

The version shown in Settings > About comes from `version` in `package.json`. `vite.config.ts` reads it and
injects it as `__APP_VERSION__` at build time, so change it there and nowhere else. The Docker build copies
`package.json` into the build stage, so the image gets the same number.

### Reading data

Components read through `useG(path)` or `useObjects(entity)` in `lib/data.ts`. The query key is `['g', path]`,
so two screens that need the same list share one request. `useMaster()` joins products, units, places, groups
and stores into lookup maps.

### Staying current without reloading

Grocy offers a tiny "last changed" value. `useLiveSync()` asks for it through a chained timer, so two checks never
overlap, and only when it moves are the queries marked stale, so open screens refetch what they show. It is kept
outside the query cache, so a check that finds nothing new does not rewrite the copy saved on the device.

Checks run only while the page is visible and online. The delay before the next one comes from `nextPollDelay()`
in `lib/pace.ts`, which receives the time since anyone last touched the app or the data last changed. It waits 15
seconds while that time is under a minute, 30 seconds up to five minutes, and a minute after that. A touch after
a pause checks at once if the last check is more than 15 seconds old. Becoming visible or coming back online also
checks at once.

### Changing data

Changes go through `act(run, done)`. It runs the call, refreshes the data, shows a message with an optional Undo,
and turns failures into an error message. It returns `false` on failure so a wizard can stay open.
Stock changes are undone through Grocy's own transaction undo.

### Working offline

- The service worker saves the built app files, so the app opens without a connection. It never touches `/api`.
- Query results are kept in IndexedDB for a week, so stock and the shopping list stay readable.
- Ticking shopping items is the only change that works offline. Ticks are applied at once, saved on the device,
  sent in order, and resumed after a restart. They are laid over fresh lists until the server has them.
- Other changes need a connection. Stock bookings add to or subtract from an amount, so repeating one that might
  already have arrived could count it twice. Setting "done" twice does no harm.

`vite.config.ts` writes `sw.js` after the bundle is final. This order matters: listing a file that does not exist
makes the whole service worker fail to install. `tests/build.test.ts` guards it.

### Scanning

`lib/scanner.ts` uses the browser's own barcode reader when it supports EAN-13, and otherwise loads ZXing
(WebAssembly) from this server, never from a CDN. The camera asks for 1920×1080 at up to 15 frames a second and
decodes four times a second. It is released when the page is hidden, when a form keeps the scanner paused for 5
seconds, and after 60 seconds without a barcode. "Scan again" starts it. A short pause, such as a lookup, keeps
it on. The scan page looks the code up in Grocy, tries both the 12 and
13 digit forms of a UPC-A code, then opens a stock wizard. With Quick scan on, it saves at once unless something
must be asked. Unknown codes can be linked to a product or used to create one. Small UPC-E codes are saved as the eight digits printed on the package. Some readers report them expanded to 12 or 13 digits, so `barcodeVariants()` in `lib/stock.ts` expands or compresses a code and Grocy is asked for each form. A cancelled scan can be read again after 2.5 seconds if the code is still in view; a saved one must leave the view first (`lib/scanRepeat.ts`).

## Security

| Risk | Protection |
| --- | --- |
| Leaked API key | It stays on the server. Redirects from Grocy are not followed, so the key cannot be carried to another host. |
| Misuse of the proxy | An allowlist of methods and paths. Path tricks such as encoded `..` are refused. |
| Guessed password | At least 12 characters, scrypt, constant-time comparison, 5 failures per address in 15 minutes |
| Stolen session | `HttpOnly`, `Secure`, `SameSite=Strict`, `__Host-` cookie. Tokens are stored hashed. Sessions last 30 days after last use. |
| Lost device | "Sign out everywhere" ends all sessions and removes all push subscriptions, as does changing the password. |
| Cross-site requests | `SameSite=Strict` plus a header that other sites cannot send |
| Injected scripts | A strict content security policy, and DOMPurify on Grocy's rich text |
| Harmful uploads | Only known image types and PDF are served back. |
| Server tricked into calling other hosts | Push messages go only to known browser push services. |
| Leaked settings | Only the currency and feature flags of Grocy's configuration reach the browser. |
| Compromised container | Non-root user. The supplied Compose file adds a read-only file system, no capabilities and `no-new-privileges`. |

Known limits:

- There is one shared password and one Grocy user behind the API key. Pantry does not separate family members.
- The sign-in limit is in memory, so a restart clears it.
- `CLIENT_IP_HEADER` is trusted as given. Anyone who can reach the server without passing the proxy that sets it
  can fake their address and avoid the sign-in limit, so do not expose the port to untrusted networks.
- The copy in IndexedDB is not encrypted by Pantry. Signing out removes it from that device; signing out
  everywhere removes it from another device the next time the app there contacts the server.

## Grocy details worth knowing

- "Never expires" is the date `2999-12-31`.
- Deleting all stock is a stock count to zero (`/stock/products/{id}/inventory`, `new_amount` 0, or the tare weight for a weighed product). Grocy books it as a correction, so it is not counted as used or spoiled. Grocy refuses to set a parent to zero while its sub products hold stock, so each product with its own stock is emptied separately (`deleteTargets()` in `lib/stock.ts`), and one Undo reverses them all.
- `/stock` leaves out a product once nothing is left, so "Out of stock" is found by comparing with the active products (`usedUp()` in `lib/stock.ts`).
- Grocy's recipe shopping endpoint always uses the first list, so Pantry works out the needs itself (`lib/shopFor.ts`) and adds each one to the chosen list.
- `due_type` 1 is "best before" (quality) and 2 is "expires on" (safety).
- Prices and stock amounts are per stock unit. Units are converted before sending.
- Weighed products expect the scale reading, including the container and, when adding, what is already there.
  `lib/stock.ts` handles this, so people only ever enter the content.
- An unknown barcode answers 400, not 404.
- Deleting a recipe leaves its ingredients behind, so Pantry deletes those first.
- Deleting records that are still in use leaves broken references. `EntityForm` accepts an `inUse` check that
  offers hiding instead.

## Decisions

| Decision | Reason | Cost |
| --- | --- | --- |
| Proxy Grocy's API instead of designing a new one | Little server code, and Grocy's documentation applies | The app must know Grocy's quirks |
| Allowlist, not blocklist | New Grocy endpoints are closed by default | Each new call needs a line in `allowlist.ts` |
| Poll a "last changed" value, outside the query cache | Grocy has no change events. Polling through the cache wrote the whole saved copy to the device on every check. | Up to 15 seconds of delay while in use, and up to a minute on a screen left idle for some time. `lib/pace.ts` sets the steps. |
| Release the camera when idle or paused | A running camera drains the battery, and it is only needed while someone is scanning | A scanner that has gone idle needs one tap to restart |
| One JSON file for state | A handful of devices do not need a database | A single server process |
| Hand-written CSS | Small, no framework, works with the strict policy | Shared classes need discipline |

## Tests

| File | Covers |
| --- | --- |
| `server.http.test.ts` | The real server process against a fake Grocy: sessions, headers, key handling, limits |
| `server.test.ts` | Allowlist, sign-in limiter, reminder text and timing |
| `stock.test.ts`, `mealNeeds.test.ts` | Default dates, amounts, prices, barcodes and shopping needs |
| `dates.test.ts` | Month clamping and the zoomed-out calendar |
| `tick.test.ts` | Offline ticking, retries and restarts |
| `build.test.ts` | The service worker lists only files that exist |

There are no automated browser tests in the repository. Check screens, the camera and push by hand.
