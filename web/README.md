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
  workspace that has personal events and no calendar opens on the timetable. Its
  own `exam` mark counts before the words of its title; only the phone sets it.
- What a student removes together, such as an event and its tasks, goes in one
  `work`, so that one undo brings all of it back. Give `tx.add` the whole item: an
  undo does not remove one that the same `work` changed afterwards.
- What the website writes by itself goes through `tx.fill` (an item, or the fields that
  one never had) and `tx.repair` (values that follow others). Neither is part of the
  undo, and an account receives them without a time, apart from what is typed with
  `tx.set` in the same `work`. What is typed there stays, also when `tx.repair` comes
  after it. In an account, an event or a task that was deleted never gets its id back:
  `tx.fill` refuses the whole `work`, so give another one.
- A task is a row with an `owner`: a copy of its class, or the id of a personal
  event. `matchWorkspaceTasks()` finds the owners again at each display, with
  `@timecalendar/client-core/tasks`, and `store/taskEdits.ts` writes. The page of
  the tasks shows every row, also one whose owner this version cannot read. Never
  delete or rewrite a task because its class is not found: the class can come back.
- A text being typed is kept by `useTaskEditing`, and not by its list. The last one
  is saved after the one before, also when its list closes meanwhile. Call
  `saveAll(event)` before you remove an event: its tasks then go, and come back,
  with their last text. When it cannot save, the event stays.
- The undo of a task is in its list (`useTaskUndo`), not in a toast: the keyboard
  cannot reach a toast while a dialog is open.
- A later version of the database may add tables, and never remove one: a tab
  of the previous version can still be open.
- `tc_web_workspace_v1` in `localStorage` is what the version before wrote. It
  is never written. Every write, the one at the start included, first compares it
  with what the last import read (`legacyImport.ts`), in the same transaction:
  an edit is then newer than all it holds. Only a value that is there and valid
  counts as an edit, and an item that is missing never counts as deleted.
- A block that cannot be read is not an absent block: nothing is recorded as
  imported, and an edit made meanwhile stays when the block can be read again.
  The same goes for one field that is damaged. An exam mark made meanwhile wins
  over an older one of the block that is known by its id.
- A write reads first, then sends all its changes at once: a page that closes
  saves all of it or nothing. When the storage is full, the whole write is tried
  again without the timetables, which the server can send again. In one `work`,
  what is called on a table at the same time runs in the order of the calls.
- `missingAt` on a calendar is the last refresh that said that the server no
  longer has it (`missingCalendars.ts`). It keeps its last classes, which the
  server cannot send again: no write gives them up, even when the storage is
  full, and a refresh asked for before that date does not replace them. It is
  saved before the rest of the refresh, and cleared only with the classes of a
  later one. Only an answer that names every calendar once and does not
  contradict itself changes anything. A calendar added again takes the place of
  the missing one, under the same id, so what is marked on its classes stays.
  Until its first refresh it shows the last classes of the missing one, and no
  write gives those up either (`ofReplaced`). It is replaced or removed only
  when it still has the token that the student saw.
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
  in the middle of an emoji. At the start of each write, and after a refresh, it
  receives the copy of its class, once and outside the undo, when exactly one
  class of all the saved calendars has this id. The classes that a full storage
  did not save count too. Its key does not change. Without a copy it still applies
  by its id, as an exam only: it never hides a class.
- Two classes with one id and one start but another title are two classes: the
  `key` of a `WorkspaceEvent` has its title.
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

### With an account

`src/modules/sync/` keeps the data of a signed-in student. Without an account, a
page only looks for `tc_web_account_v1` in
`localStorage` and for a cookie, and loads nothing of this folder's store. With
the switch off it reads the cookie only where the first one is there: a browser
that keeps an account never shows it to somebody else, but opens no new one.

- **A page shows one calendar in its whole life.** `openWorkspace` decides which
  one, from two facts of this browser: the account kept here, and
  `__Host-tc_person`, the cookie that says who is signed in. It needs no network.
  `whatToShow` (`session/whatToShow.ts`) is this table:

  | Kept here              | Nobody signed in   | Its student  | Somebody else              |
  | ---------------------- | ------------------ | ------------ | -------------------------- |
  | Nothing                | The local calendar | -            | Their account              |
  | An account, joined     | That account       | That account | A question, to remove it   |
  | An account, not joined | The local calendar | That account | Their account, no question |

- After that, `check()` compares the same facts with the page: when it wakes or
  gets the focus, when another tab changed the account of this browser, and when
  our server refuses a request. An account that must no longer be shown is emptied
  **for good**: `useAccountSession` says why (`left`), a button loads the page
  again, and nothing that ends later brings anything back. A page never loads
  itself. It never hides while it waits for the network.
- The local calendar is never emptied. Once an account received it, the page is
  outdated: it asks to be loaded again and refuses every edit.
- `__Host-tc_person` (`src/lib/session/signedIn.ts`) is set and cleared in the same
  answers as the session cookie, and gives no right. A page signs out by removing
  it, also offline, right after the last write of the engine: our server ends a
  session that arrives without it. It takes the two cookies away only in the answer
  to a page that loads: any other answer can come after the next sign-in. A browser
  can keep a cookie without a word, so a page reads it again, and its sign-out is
  not finished before it is gone.
- An account has a database of its own, with its items, what was not sent yet and
  the texts to offer back, or the same rows in memory when the student did not
  ask to stay signed in (`store/accountStore.ts`). The sync engine sees a
  `SyncStorage` (`@timecalendar/client-core/sync`), and the screens keep using
  `saveEdit`: each edit is saved with its rows of the queue, in one transaction.
- In memory, nothing of the account is written in the browser, preferences
  included.
- **A browser keeps one account at most.** Which one is a row in the `meta` table
  of the browser's own database (`givenToAccount`), and nowhere else.
  `tc_web_account_v1` only says to look, and its value means nothing. A database
  that cannot be read is an error, never "no account".
- What the browser held before the account stays in its own database, closed: no
  page writes there, and the account starts with a copy, to read only until the
  student says whether to add it. A sign-out, a
  cancelled sign-in or an account never joined opens it again as it was. What was
  added to the account is erased with it. Everything else is erased 30 days after
  the student answered: the age is looked at when it would be put back.
- When our server lost an account that this browser still has, the student joins
  once more, and what is then set aside is a copy of the account itself
  (`ownCopy`). [Put back] brings back this copy and not the older calendar. It does
  not come back by itself: without [Put back] it counts as lost.
- [Cancel] and a late answer change nothing once the account is joined, by another
  tab or before our server lost it: only an account that still waits for its first
  answer ends there (`endJoining`).
- When the kept account is of somebody else, `useAccountSession` has a `question`:
  `cancel` signs out again, `remove(confirmed)` removes the kept account. Then the
  page is loaded again. Nothing about the question is stored. Once somebody else
  signs in or the kept account is another one, `check` takes it off the screen, and
  an old `cancel` signs nobody out.
- **A sign-out erases what the student agreed to, and nothing else.** `readRest`
  gives the account kept for them with its revision, or its absence, and
  `endRest` writes it down in the page once they agree. The transaction that ends
  the account checks this revision, and the page asks again when it changed. What
  could not be read is never zero: with edits that no question told of, the account
  stays. Tried again, a removal goes on with the same account, and never touches
  that of a later sign-in.
- When our server says that the account was deleted, nobody is asked. The
  transaction that ends it counts its edits, and the page gives this number, also
  after another try. An answer about an older sign-in ends nothing. The page also
  tells the others, with the number (`session/deletionNews.ts`): nothing of that is
  stored, and a page that missed it says that the student is signed out.
- `/account-deletion` shows no calendar, and a student can leave there too. When
  this browser keeps their account, its sign-out leads to the question of the
  calendar (`/app?signOut=1`), and its deletion removes the account
  (`session/publicPage.ts`). That code is loaded only when there is an account.
- How an account ends is written in its own database, in the transaction that
  erases it: no edit is accepted after that. A page that closes in the middle
  leaves a sign-out that the next one finishes, before it shows anything.
- Without Web Locks no account can be opened (`canOpenAccount`). Opening and ending
  an account wait for no lock. A page whose account is in memory holds a lock of
  its own (`session/memoryPages.ts`): another page takes that lock to make it look
  again who is signed in, and a page that is still right takes a new one. It stays
  in memory when another page of the same student keeps the account, and is over
  after 12 hours by its own clock.
- `createSender` lets one tab at a time talk to the server. The others show what
  it saves.
- `store/workspaceRecords.ts` has the names and values that differ between a row
  of the screens and an item of the account. A field that no screen knows goes
  through unchanged. The account only knows a cleared field: an undo that takes a
  field away sends it as cleared.
- In an account, the name of a calendar is the student's own and stays in the
  account: neither adding nor renaming sends it to the calendar that others share.
- A calendar that is added again in the place of a missing one is sent as a
  creation once more, the only change that carries a link. In an account it has
  no undo: the old calendar no longer exists. When the account puts another
  calendar behind a subscription, it is no longer missing, and the last classes
  of the one before stay until the first refresh (`moveTimetables`).
- An account never takes a deleted id again. The undo of a removal therefore adds
  the event or the task under a new id, whether the removal was sent or not
  (`undoWork`).
- A mark on a class whose key is only of this browser is never sent. It has a
  refused row in the queue, so it counts in the warning of a sign-out.
- `e2e/account-storage.spec.ts` runs the real store in three browsers, in a page
  without a screen (`e2e/account-page.ts`).

### The screens of the account

`src/modules/account/` holds every screen of the optional account, with the texts
of `docs/projects/cloud-sync/screens.md`. The switches are off outside local work,
so students do not see them.

- The switch is `VITE_ACCOUNT_SIGN_IN`: only `on` turns it on. Off, `AccountGate`
  does nothing, and the code of the screens is not downloaded. `pnpm worker up`
  turns it on. Our API has switches of its own (`readAccountOffer`): signing in is
  offered only when both say so.
- `data/accountSource.ts` is the one place that connects them: `openAccount()`
  gives the sync client and the session, or `null` when signing in is not offered
  and nobody is signed in. An account that is no longer on this page still has a
  session, to say why.
- `data/accountConnection.ts` makes a new client for each account that the page
  opens, and ends it with the account. `data/syncRunner.ts` decides when it talks
  to our server: when the page opens, right after the data joined the account, two
  seconds after the last edit, when the student or the network comes back, and
  when the time given by a refusal is over.
- The browser never sees a token. `data/accountServerFns.ts` has the calls, as
  server functions, and `data/accountNetwork.ts` turns their answers into those of
  the engine. When the login server is down the session stays: only our own code
  for an ended session ends it.
- The calendar mentions the account in a few places only, listed in
  `places.test.tsx`. They take the components from `useAccountScreens()`, which is
  `null` without an account, and never import `screens.ts`.
- When the account leaves this page (sign-out here or in another tab, somebody
  else's session, deletion), `AccountProvider` renders `AccountGone` in place of
  the calendar, so nothing of it stays mounted. `left` says why, how many edits
  were lost and whether something is still to remove, with a button to try again.
- One browser keeps one account. While `session.question` is set, because somebody
  else has just signed in, `KeptAccountPage` takes the place of the calendar. It
  must show nothing of the first person, not even the name of a calendar.
- One place clears what a person leaves on the page: `business/useVisit.ts`. When
  `left` or `question` appears, the messages and the answers of our server go. Code
  that ends later asks `usePageVisit().isOver`. Show a message with `useToast()`,
  never with `sonner`: it says nothing once the visit is over. A test checks it.
- Whatever loses edits that are not in the account, or texts thrown away by a
  deletion that are still offered (signing out, a reload in a temporary session),
  shows them first, with `LossWarning`. `KeptAccountPage` only says how many.
- Stories and tests use the stand-in client of `@timecalendar/client-core` through
  `testing/`. Nothing else may import it: a test checks it.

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
from `src/lib/oidc-env.ts` reads them, and nothing sends them to the browser.
Values: [server/README.md](../server/README.md).

A sign-in also needs the settings below (`src/lib/session/settings.server.ts`).
When one of them, or `VITE_FRONTEND_URL`, is missing or cannot be read, the
website has no sign-in and `/account-deletion` only says where to write.

| Setting              | Secret | What it is for                                                                                                |
| -------------------- | ------ | ------------------------------------------------------------------------------------------------------------- |
| `OIDC_CLIENT_SECRET` | yes    | Proves to the login server that the client `app` is our server                                                |
| `WEB_SESSION_KEY`    | yes    | Seals the sessions in Redis: 32 random bytes in base64. A new one signs everybody out                         |
| `REDIS_URL`          | yes    | The Redis of the sessions: `redis://` or `rediss://`, special characters of the password written as `%` codes |
| `REDIS_KEY_PREFIX`   | no     | Keeps the sessions of several environments apart in one Redis                                                 |

## Signing in

`src/lib/session/` keeps a sign-in on our web server. The browser only holds a
random id, in the cookie `__Host-tc_session`; the tokens are sealed in Redis. A
second cookie, `__Host-tc_person`, tells the page who is signed in
([With an account](#with-an-account)). Set and clear both together
(`sessionCookies`, `expiredSessionCookies`), and never log the second one.
The screens of the account and `/account-deletion` link to it.

- **Start it with a link** to `/auth/sign-in?to=<path>&lang=<fr|en>`, never a
  form: `form-action 'self'` of the content policy stops a form that ends at the
  login server. `to` accepts only a path of this site. `/auth/callback` ends it.
  `&method=google` or `&method=apple` goes straight to their page.
- **Two lengths**, both decided by our server: 12 hours after the sign-in, or 30
  days without use with `&stay=1` ("Rester connecté sur cet ordinateur"). A
  sign-in for `/account-deletion` is always the first. `&stay=1` counts only when
  the browser says that the link is on this site (`Sec-Fetch-Site: same-origin`).
- **Confirm with Apple** with `&with=apple&session=<session>`, where `session` is
  the one of the page (`DeletionState`). It confirms the student of that session
  and of no other: when somebody else signed in meanwhile, the page comes back
  with `?notice=changed`. The confirmation serves once: `sessions.forgetApple(id)`
  after its use, or when the student cancels.
- **A sign-in never goes by itself.** Every one sends `max_age=0`: when the login
  server still knows somebody, because their sign-in did not finish here, it asks
  for the password again and offers another account. Never `prompt=login`, which
  would travel to Google and Apple.
- **The address of the student** is read from the token (`addressOf`), for their
  own page only: never in a log, an error or a web address.
- **No link opens a dialog that deletes.** A tab can be loaded again after
  another student signed in, with the same web address.
- **Call an account route** with `callAccountApi(sessions, id, call)`, on the web
  server only. It adds the access token and renews it when needed, once for the
  requests that arrive together: the login server ends a session whose renewal
  token is used too often.
- **Sign out** with `sessions.end(id, person)`. `person` is who the page shows: a
  tab that stayed open cannot end the session of the next student.
- **`src/start.ts` protects the server functions** against other sites. TanStack
  Start does it by itself only while this file does not exist, so
  `createCsrfMiddleware` must stay. `src/start.test.ts` and
  `e2e/account/session.spec.ts` fail without it. It does not cover a route with
  `server.handlers`: write a change as a server function with `method: "POST"`.
- **Redis or the login server away** is an `UnavailableError`, without a cause:
  the errors of their clients hold tokens. Never log one of those.
- Everything about an account answers with `NO_STORE`. A new page or route needs
  it in `vite.config.ts`.
- In a browser, `__Host-` cookies need https or `localhost`. WebKit also refuses
  them on `http://localhost`: locally, use Chrome or Firefox.

### Tests with the real server

`e2e/account/` runs the built website in three browsers with the real NestJS
server, Postgres, Redis and the local login server. `pnpm worker up` starts the
last three. Then, from the repository root:

```bash
pnpm web:e2e:account                                   # builds both, runs all
pnpm web:e2e:account --project=firefox -g "signs out"  # one browser, one test
```

- They have a config of their own (`playwright.account.config.ts`) and a CI job
  for each browser, so the tests of `pnpm --filter @timecalendar/web e2e` stay
  quick.
- Each worker starts its own website and server, with its own realm, database and
  Redis keys, and removes them. Each test has its own new student.
- `e2e/account/bench/` holds the tools: `site` moves the clock of the website,
  takes away Redis or the login server, and pauses something as an operator does;
  `site.server.way` loses, holds and lists the requests to the server; `phone` is
  another device of the student, with the engine of the apps.
- A failed test keeps its trace, the logs of the website and of the server, and
  the list of the requests, in `test-results/account/`.
- `devices.spec.ts` has two phones and no page, so it runs once.
- `joined/` has the calendar joined to an account: `joining`, `kinds`, `limits`,
  `staying` (the box, a restart, 12 hours), `tabs`, `leaving` (the public page, a
  cancelled question) and `ending` (pauses, sessions that end, deletions).

The cases 1 to 15 of `docs/projects/cloud-sync/edge-cases.md`, about joining:

| Case                               | Where                                                                         |
| ---------------------------------- | ----------------------------------------------------------------------------- |
| 1, 2, 3, 4, 5, 6, 8, 9, 10, 11, 12 | `joined/joining.spec.ts`, the numbers are in the names of the tests           |
| 7, one link read with two schools  | A rule of the server: `server/src/modules/sync/calendars/address-key.test.ts` |
| 13, the old Flutter app            | Not on the web                                                                |
| 14, 15                             | `joined/limits.spec.ts`                                                       |

`src/modules/sync/store/simulator.test.ts` plays the scripts of the simulator of
`client-core/` with the storage of the website, in memory and in a database. It also
plays random ones when asked, from the seed `SIMULATOR_FROM`:

```bash
SIMULATOR_SCRIPTS=2000 pnpm --filter @timecalendar/web exec vitest run src/modules/sync/store/simulator.test.ts
```

`VITE_ACCOUNT_SIGN_IN` offers the account when it is `on`, and is off otherwise
(see "The screens of the account").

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
- `src/modules/` (home, about, school, assistant, calendar, account, support,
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
