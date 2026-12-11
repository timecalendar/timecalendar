# TimeCalendar Web

The public site and the in-app import assistant of TimeCalendar, built with
[TanStack Start](https://tanstack.com/start) (TanStack Router, server-side
rendering, server functions) on Vite and Nitro, styled with MUI v9 and a small
TimeCalendar design system documented in Storybook.

It serves:

1. **The public site**: the landing page, `/about`, the school directory
   (`/ecoles`, `/ecoles/$seoSlug`, `/universites/$seoSlug`, rendered on the
   server with their SEO metadata and JSON-LD), the privacy policy and the
   support pages (French and English).
2. **The student calendar** (`/app`, `/calendar` redirects to it): a read-only
   timetable workspace (5-day, week, day and agenda views, a phone day
   timeline). Calendars, preferences and the last synced events live in the
   browser (`localStorage`); server functions relay sync and import calls to the
   backend so tokens never travel in a URL. Quick course search (`⌘K`, `/`),
   RFC 5545 `.ics` export (one course, one calendar or everything visible) and
   a print-only timetable (`@media print`). The timed grid is FullCalendar
   Standard (MIT) behind the `TimedCalendarGrid` seam.
3. **The shared timetable** (`/c/<token>`): a read-only public viewer of one
   calendar with the same views, search, `.ics` download and print, and a way
   to save it to the browser workspace. It is served with
   `X-Robots-Tag: noindex, nofollow, noarchive` and `Referrer-Policy:
   no-referrer`, and no Open Graph tag repeats the token.
4. **The import assistant** (`/assistants/…`): WebView pages the mobile app opens
   to help a student export their timetable from ADE, Hyperplanning, Celcat or
   any iCal source. They talk to the app through `window.NativeApp.postMessage`.

## Getting started

From the repository root, install the workspace and build the API client types:

```bash
pnpm install
pnpm --filter @timecalendar/api-client run tsc
```

Copy the environment file and start the dev server (port 3006):

```bash
cp web/.env.local.sample web/.env.local
pnpm --dir web run dev
```

## Runtime configuration

`VITE_BACKEND_URL` and `VITE_FRONTEND_URL` are read from the server's
environment at request time (the Kubernetes deployment injects them), never
inlined at build time. The root route serialises them into
`window.__TIMECALENDAR_ENV__`, so `getPublicEnv()` from `src/lib/env.ts` works on
both sides. The legacy `NEXT_PUBLIC_BACKEND_URL` / `NEXT_PUBLIC_FRONTEND_URL`
names are still accepted as fallbacks when the `VITE_*` value is unset.

## Container image

`web/Dockerfile` builds from the repository root (the pnpm workspace);
`web/Dockerfile.dockerignore` narrows the context to the workspace manifests,
`web/` and the generated API client:

```bash
docker build -f web/Dockerfile -t timecalendar-web .
docker run --rm -p 3000:3000 \
  -e VITE_BACKEND_URL=https://api.timecalendar.app \
  -e VITE_FRONTEND_URL=http://localhost:3000 \
  timecalendar-web
```

## Scripts

| Script                    | What it does                                                   |
| ------------------------- | -------------------------------------------------------------- |
| `dev`                     | Vite dev server with SSR on <http://localhost:3006>            |
| `build`                   | Production build into `.output/` (Nitro, self-contained)       |
| `start`                   | Serves `.output/server/index.mjs` (`PORT`, default 3000)       |
| `typecheck`               | Generates the route tree, then TypeScript 7 `--noEmit`         |
| `lint` / `lint:check`     | Oxlint (type-aware)                                            |
| `format` / `format:check` | Oxfmt                                                          |
| `test`                    | Vitest (jsdom): env, token contrast, calendar store and dates  |
| `storybook`               | Storybook on <http://localhost:6006>, light/dark scheme toggle |
| `build-storybook`         | Static Storybook into `storybook-static/`                      |

## Project structure

- `src/routes/` — file-based routes (thin: loader, `head`, layout)
- `src/modules/` — feature modules (home, about, school, assistant, calendar,
  public-calendar, support, privacy-policy, shared chrome); the calendar kit's
  stories live next to its components
- `src/design/` — the design system: tokens (light and dark), the MUI theme
  (`--tc-*` CSS variables), the OKLCH event appearance shared with the mobile
  app, presentational components and their stories
- `src/lib/` — runtime env, API client factory, SEO helpers
- `public/` — static files served as-is
