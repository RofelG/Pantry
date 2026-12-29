# Pantry

A mobile-first web app for an existing Grocy. A small Node server holds the Grocy API key; the React app talks
only to that server.

Read before changing things:

- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for structure, data flow and security
- [docs/DESIGN.md](docs/DESIGN.md) before touching any screen or text
- [README.md](README.md) for settings and deployment

## Commands

```sh
npm run typecheck   # must pass
npm test            # must pass; includes a real build
npm run build       # writes dist/
npm start           # serves dist/ on port 3080, reads .env
npm run dev         # server with restart; run together with dev:web
npm run dev:web     # web app with live reload
```

Run one test file with `npx vitest run tests/stock.test.ts`.

## Owner's rules

- **Delegate code.** Cheaper subagents write the code. The main agent plans, briefs, reviews and tests, and makes
  sure the result does not stray from the idea.
- **Always make a new branch** for a new feature or change. Never commit changes straight to `main`.
- **Every pull request raises the version by 0.0.1** from the one on `main`, with
  `npm version patch --no-git-tag-version`. **A GitHub release decides the bigger step**: 0.1 (`minor`) or 1.0
  (`major`). Ask the owner which. The app is before its first full release, which started at 0.1.0.
- **Wizards for everyday actions**, never a long scrolling form. Only master data editing may be one long form.
- **Dates must be easy to pick.** Always use `DateField`, which opens full screen and centred.
- **Mobile first and easy**, with "i" buttons (`<Info topic>`) that explain things.
- **Fast, without page reloads**, and with proper security practices.

## Never

- Print, log, commit or send to the browser the values in `.env`. Check that a setting exists without showing it.
- Commit `.env`, `data/` or `deploy/`. This repository is public: no real addresses, domains or personal details.
- Test changes against the owner's real Grocy. It holds real household data. Only read from it, and only when
  asked. Use a throwaway Grocy container for anything that writes.
- Loosen the content security policy, the allowlist, the cookie or the container hardening to make something work.
- Load scripts, fonts or WebAssembly from another host. The policy blocks it.

## Conventions

- Server code runs as TypeScript without a build. Use only erasable syntax (no enums, no parameter properties) and
  write the `.ts` extension in relative imports.
- Read through `useG` or `useObjects`. Change through `act()`, which refreshes, reports errors and offers Undo.
- A new Grocy call needs a line in `server/allowlist.ts`, as narrow as possible, and a test.
- Dates are `YYYY-MM-DD` strings. Use the helpers in `src/lib/dates.ts`, not `Date` arithmetic.
- Amounts and prices go to Grocy in stock units. Use the helpers in `src/lib/stock.ts`.
- Put rules in `src/lib/` as plain functions and test them there.
- Rich text from Grocy goes through `Html` or `clean()`. Never use it raw.
- Use the CSS tokens and existing classes. Use `style` only for computed values, such as a bar width. No CSS framework.
- Comments say why, not what. Prefer the browser or an existing helper to a new dependency.

## Traps

- `web-push` has no default export: use `import * as webpush`.
- The service worker file list must be written after Vite's own cleanup (`order: 'post'`). One missing file stops
  the worker from installing.
- Only shopping ticks may be queued offline. Repeating a stock booking would count it twice.
- `<Sheet>` renders its own `ToastSlot`, because open dialogs cover the page.
- Grocy answers 400 for an unknown barcode, and leaves ingredients behind when a recipe is deleted.
- Changing `APP_PASSWORD` signs out every device and removes its notifications.
- The `TODO(human)` in `src/lib/urgency.ts` is reserved for the owner. Leave it unless asked.

## Before saying it is done

1. `npm run typecheck` and `npm test` pass.
2. For a change on screen, look at it at 320, 375 and 1280 px, in light and dark, against a throwaway Grocy.
3. If the server, dependencies or `Dockerfile` changed, build the image and check `/healthz`.
4. Update the documents above if they are no longer true.
5. Say plainly what was not tested. The camera and push need a real phone.
