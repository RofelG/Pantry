# Pantry

A mobile-first web app for [Grocy](https://grocy.info): stock, barcode scanning, expiry dates, shopping list,
recipes, meal plan, chores, tasks, batteries, spending and daily notifications. It installs to your phone's
Home Screen and talks to your existing Grocy. Your data stays in Grocy.

## Get a Grocy API key

In Grocy, open the wrench menu, choose **Manage API keys**, then **Add**. Copy the key into the settings below.
Never put it in a file you commit or share.

## Run locally

Needs Node 24 or newer.

```sh
npm ci
cp .env.example .env    # fill in GROCY_URL, GROCY_API_KEY and APP_PASSWORD
```

While developing, set `ALLOW_INSECURE_COOKIE=true` in `.env`, then run these in two terminals:

```sh
npm run dev        # the server, on port 3080
npm run dev:web    # the web app with live reload; open the address it prints
```

Or run it the way production does: `npm run build`, then `npm start`, and open http://localhost:3080.

`npm run typecheck` and `npm test` check the code.

## Put it on TrueNAS SCALE

Build the image on your computer, copy it over and load it. Replace `user@truenas` with your own login.

```sh
docker build --platform linux/amd64 -t grocy-web:latest .
docker save -o grocy-web.tar grocy-web:latest
scp grocy-web.tar user@truenas:/tmp/
ssh user@truenas "sudo docker load -i /tmp/grocy-web.tar"
```

Then in TrueNAS open **Apps > Discover Apps > Custom App > Install via YAML**, paste `docker-compose.yml`,
replace the placeholders and install.

**Update:** repeat the four commands above, then stop and start the app in TrueNAS. If it still shows the old
version, edit the app and save it again so the container is recreated. Your sign-ins and notification settings
are kept in the `/data` volume.

## Use it over https

Camera scanning, notifications (push), the service worker that makes the app work offline,
installing to the Home Screen and signing in all need https.
With a Cloudflare tunnel, add a public hostname (for example `pantry.example.com`) whose service is
`http://TRUENAS_ADDRESS:3080`, and set `PUBLIC_URL` to the https address. Do not forward the port on your router.

## Settings

| Setting | Needed | What it is |
| --- | --- | --- |
| `GROCY_URL` | yes | Address of your Grocy. A LAN address is fastest. |
| `GROCY_API_KEY` | yes | The key from Grocy. Only the server sees it. |
| `APP_PASSWORD` | yes | What you type to sign in. At least 12 characters. |
| `PUBLIC_URL` | for notifications | The https address of this app. |
| `CLIENT_IP_HEADER` | no | Header with the visitor's address, for the sign-in limit. Cloudflare: `CF-Connecting-IP`. |
| `TZ` | no | Timezone of the container. |
| `PORT` | no | Default 3080. |
| `DATA_DIR` | no | Where sessions and notification settings are saved. `/data` in Docker. |
| `ALLOW_INSECURE_COOKIE` | no | `true` allows signing in over plain http, for local testing only. |

`GROCY_URL`, `GROCY_API_KEY` and `APP_PASSWORD` can also be read from a file, for Docker secrets:
add `_FILE` to the name.

## Security design

- The Grocy API key stays on the server. The browser only gets a session cookie (HttpOnly, Secure, SameSite=Strict).
- Only the Grocy calls the app needs are passed through; everything else is refused.
- Sign-in attempts are limited. Set `CLIENT_IP_HEADER` only when the app is reached through a proxy you control,
  because a direct visitor could fake that header.
- A strict content security policy blocks inline and third-party scripts.
- Changing `APP_PASSWORD` signs every device out and removes notification subscriptions.
- The offline copy of your data is removed from a device when it signs out. The service worker never stores API responses.
- The container runs without root, with a read-only file system and no extra privileges.

## More documentation

- [Architecture](docs/ARCHITECTURE.md): how it is built, and why
- [Design](docs/DESIGN.md): how it should look and behave
- [CLAUDE.md](CLAUDE.md): working rules for Claude Code

## Still done in classic Grocy

User accounts and permissions, API keys, custom fields, label and thermal printing, uploading manuals
and merging products.
