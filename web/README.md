# TimeCalendar Web

The public site and the in-app import assistant of TimeCalendar, built with
[TanStack Start](https://tanstack.com/start) (TanStack Router, server-side
rendering, server functions) on Vite and Nitro, styled with MUI v9 and the
TimeCalendar design system (`@timecalendar/design`, in `design/` at the
repository root), documented in Storybook.

It serves:

1. **The public site**: the landing page, `/about`, the school directory
   (`/ecoles`, `/ecoles/$seoSlug`, `/universites/$seoSlug`, rendered on the
   server with their SEO metadata and JSON-LD), the privacy policy and the
   support pages (French and English).
2. **The student calendar** (`/app`, `/calendar` redirects to it): a local-only
   timetable workspace (5-day, week, day and agenda views, a phone day
   timeline). Calendars, subjects, exam marks and the last synced events live in
   the browser (see [The student's data](#the-students-data)); server functions
   relay sync and import calls to the backend so tokens never travel in a URL.
   Quick course search (`⌘K`, `/`),
   RFC 5545 `.ics` export (one course, one calendar or everything visible) and
   a print-only timetable (`@media print`). The timed grid is FullCalendar
   Standard (MIT) behind the `TimedCalendarGrid` seam.
3. **The import assistant** (`/assistants/…`): WebView pages the mobile app opens
   to help a student export their timetable from ADE, Hyperplanning, Celcat or
   any iCal source. They talk to the app through `window.NativeApp.postMessage`.

## The student's data

`src/modules/calendar/store/` keeps it in an IndexedDB database, one row per
item (`workspaceRows.ts`), so that two tabs keep each other's edits.

- Every edit goes through `saveEdit(work)`. In `work`, change fields with
  `tx.set(table, key, fields)` rather than replacing a row. It resolves to
  `{ value, undo }`, or to `null` when nothing was saved: the student was then
  told, and the screen must not say that it was. `undo` takes that edit alone
  back. Use `useSavedMessage()` for the message of an edit that worked: without
  storage, it is kept only until the page is closed.
- A field that is absent was never set; `null` means that the student cleared
  it. An exam mark is `"forced"` or `"dismissed"`, as in
  `@timecalendar/client-core/classes`.
- A personal event is a row of its own: `components/PersonalEvents/` writes it,
  with the form rules of `@timecalendar/client-core/events`, and
  `useWorkspaceEvents()` puts it among the classes, with a `personalId`. A
  workspace that has personal events and no calendar opens on the timetable.
  Tasks have their table too, but no screen shows or writes them yet. What a
  student removes together, such as an event and its tasks, goes in one `work`,
  so that one undo brings all of it back. Give `tx.add` the whole item: an undo
  does not remove one that the same `work` changed afterwards.
- A later version of the database may add tables, and never remove one: a tab
  of the previous version can still be open.
- `tc_web_workspace_v1` in `localStorage` is what the version before wrote. It
  is never written. Every write, the one at the start included, first compares it
  with what the last import read (`legacyImport.ts`), in the same transaction:
  an edit is then newer than all it holds. Only a value that is there and valid
  counts as an edit, and an item that is missing never counts as deleted.
- A block that cannot be read is not an absent block: nothing is recorded as
  imported, and an edit made meanwhile stays when the block can be read again.
  The same goes for one field that is damaged.
- A write reads first, then sends all its changes at once: a page that closes
  saves all of it or nothing. When the storage is full, the whole write is tried
  again without the timetables, which the server can send again. In one `work`,
  what is called on a table at the same time runs in the order of the calls.
- The versions before cut titles and class ids at 300 characters. A timetable
  holds them whole. Find a subject with `subjectKeyOf` (`business/longTitles.ts`)
  or `subjectKeyOfEvent`: its key comes from the whole title. A row under a cut
  title is copied to each whole title that it stood for, once a refreshed
  timetable shows that title (`store/cutSubjects.ts`), and it stays, for a
  timetable that still has cut titles. A change of the cut row reaches the copies
  that were alike, so the old block, an undo and an open editor still work.
- Version 2 of the database made this copy once, when it opened, for the
  timetables that were there. A tab of version 1 closes then and asks for a
  reload.
- What a student marks on one class (`hidden`, `exam`) is a row of `classMarks`
  with a copy of the class: the shared rules find the class again when the school
  moves it (`business/classMarks.ts`). Its key comes from the whole id and title.
  A screen hands over the class, never a key: `markClass`
  (`store/classMarkEdits.ts`) changes every mark that applies to it.
- A mark known by the id of its class alone comes from the version before, or
  from a class that cannot be copied. Its key is `getIdOnlyMarkKey`, or a key of
  this browser when an account cannot use the id: one above 512 bytes, or one cut
  in the middle of an emoji. At the start of each write it receives the copy of
  its class, once and outside the undo, when exactly one class of all the saved
  calendars has this id. Its key does not change. Without a copy it still applies
  by its id, as an exam only: it never hides a class.
- An undo of a class mark takes the field away again, where other tables write
  `null`: a cleared field counts, and would mask an older mark on the class.
- A class is hidden by its own mark or by the `hidden` of its subject.
  `useWorkspaceEvents` leaves it out, so every view, the search, the printed page
  and the count agree. A class that is no longer in the timetable hides nothing,
  and stays in the list of hidden events. Personal events are never hidden.
- A page of the version before keeps the copies and `hidden`, which it does not
  know: it shows the hidden classes, and they are hidden again after the update.
  It shows the exam marks made here by the id of their class, but cannot remove
  one that has the new key. What it writes goes to a mark by id, which counts as
  the newest once it receives its copy.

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

`OIDC_ISSUER` and `OIDC_CLIENT_ID` are for the web server only: `readOidcEnv()`
from `src/lib/oidc-env.ts` reads them, and nothing sends them to the browser. No
page uses them yet. Values: [server/README.md](../server/README.md).

## Container image

`web/Dockerfile` builds from the repository root (the pnpm workspace);
`web/Dockerfile.dockerignore` narrows the context to the workspace manifests,
`web/`, `design/`, `client-core/` and the generated API client:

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
| `test`                    | Vitest (jsdom): env, catalogs, calendar store and dates        |
| `storybook`               | Storybook on <http://localhost:6006>, light/dark scheme toggle |
| `build-storybook`         | Static Storybook into `storybook-static/`                      |
| `test-storybook`          | Runs every story (app and design system) with a11y checks      |

## Project structure

- `src/app/` — file-based routes (thin: loader, `head`, layout), generated
  into `src/routeTree.gen.ts`
- `src/modules/` (home, about, school, assistant, calendar, support,
  privacy-policy): feature modules; the calendar kit's stories live next to its
  components
- `src/components/` — cross-module UI: layouts, navigation, links, error and
  loading states, page sections, `SuspenseErrorBoundary`
- `src/lib/` — runtime env, API client factory, i18n, SEO, toasts, native
  bridge and small helpers
- `src/locales/` — the translation catalogs, one namespace per module
- `public/` — static files served as-is

The design system lives in its own workspace package, `@timecalendar/design`
(`design/` at the repository root): tokens (light and dark), the MUI theme
(`--tc-*` CSS variables), the OKLCH event appearance shared with the mobile app,
presentational components, their `design` translation namespace and their
stories. The app imports its TypeScript source directly (`ssr.noExternal` in
`vite.config.ts`), and Storybook here renders its stories next to the app's.
