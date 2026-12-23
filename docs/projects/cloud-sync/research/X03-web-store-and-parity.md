# X03: web store, architecture and parity

Checked on 2026-12-23. Code read at `origin/main` 02f4ed27. Paths are relative to the repo. All web calendar paths start with `web/src/modules/calendar/` unless written in full.

## Summary

1. **Store:** move the student's data on the web from one localStorage blob to IndexedDB with Dexie, one record per item. Keep localStorage for screen preferences only.
2. The shipped blob loses data today. In Chromium, Firefox and WebKit, an old tab erased fields it did not know, half of forced simultaneous edits in two tabs were lost, and a full storage dropped an edit with no error.
3. **Dexie's default is not safe with an old tab open.** After an upgrade, the old tab reopened the new database by itself, wrote with old code, and erased a field the new version had added. A small guard fixes it. It must ship in the first Dexie release.
4. **Signed-in edits:** use a local queue, not online-only, through the same sync client as mobile. The web pushes at once when online, so the queue is normally empty.
5. The reason is code, not offline use. Signed-out students need local writes anyway, so online-only means a second write path for every feature.
6. Keep R06's protections: a separate database per account, deleted at sign-out, and a question before local data joins an account.
7. **Sharing:** one new workspace package, `client-core/`, in TypeScript source, with no React, React Native or DOM. The sister app already does this with Expo 58.1 and Vite.
8. I ran one 71-line sync core on Dexie and on SQLite through 300 hostile runs: 0 diverged. A deliberately broken copy diverged in 76 runs of 100.
9. **Parity** means data parity: anything a student writes or marks on one client can be seen, changed and undone on the other. It does not mean the same screens. In scope: about 3,200 to 4,600 non-test lines, in 7 slices.
10. Six of the seven slices need no server work and no account. The first gives the web the same exam detection as the phone.

## How to read this

- **OBSERVED**: I read it in the code or saw it run. **INFER**: my reasoning. **NOT CHECKED**: said plainly.
- "WebKit" is Playwright's WebKit 27.2 build on Linux. It is Safari's engine, not Safari itself.
- Two-tab tests force both tabs to write in the same millisecond. They show what can happen, not how often it does.

---

## Recommendations, ranked by confidence

### High confidence

1. **Store user data in IndexedDB with Dexie 4.4.7, one record per item.** (Part 1)
2. **Ship the version guard in the very first Dexie release**, with `disableAutoOpen: true`. Tabs that are open without it cannot be fixed later. (Part 5, B and E)
3. **Import the old blob by difference, never by a one-time copy, and never write to it again.** Tabs of today's release will still be open and will still write to it. (Part 5, H)
4. **Do not build on TanStack DB or on SQLite in the browser for this project.** (Part 1)
5. **Create one shared package, `client-core/`, for rules first and sync later.** The two exam detectors have already drifted apart. (Part 3)

### Medium confidence

6. **Queue signed-in web edits through the shared client.** This replaces R06 recommendation 11. (Part 2)
7. **Ship parity in the order: shared rules, store, hidden events, personal events, checklists, orphans, sign-in.** (Part 4)
8. **Leave the tasks hub out of parity**, but give orphaned checklist items a small list, or they cannot be reached on the web. (Part 4)

### Lower confidence

9. **One database per workspace**: `tc-local` when signed out, `tc-account-<id>` when signed in, with the event cache as a table inside. Sign-out then deletes one thing.
10. **Remove the old blob two releases or two months after the move**, whichever is later. Until then it takes part of the 5 MiB quota.

---

## Part 1. The local store

### 1.1 What the web app needs

- Three new kinds of data that exist nowhere else when the student has no account.
- A change to a record and its "to send" entry must be saved together, or not at all.
- Several tabs, some open for days, some running last week's code.
- Tables that change shape over time without losing rows.

Server rendering is not a constraint. The `/app` route has `ssr: false` (`web/src/app/app.tsx:10`). Creating a Dexie database at module level in Node worked; only a query failed, with `DatabaseClosedError` (OBSERVED).

### 1.2 Comparison

Sizes are minified and gzipped, measured with esbuild, React excluded. The Dexie, TanStack DB and SQLite columns come from the tests in Part 5 and the linked docs. The idb column is INFER, except its size: I did not build that option.

| | Blob, improved | **Dexie** | idb plus own code | TanStack DB | SQLite on OPFS |
| --- | --- | --- | --- | --- | --- |
| Version | zustand 5.1.1 | 4.4.7, stable | 8.0.4, stable | 1.0.0-rc.1.10 | sqlite-wasm 3.55.0 |
| Size | 1.4 KB, already loaded | 33.2 KB with hooks | 1.4 KB, plus what we write | 78.4 KB (IndexedDB), 87.4 KB (localStorage and offline package) | 67.7 KB, plus 415 KB of WASM, plus 18.6 KB for Drizzle |
| Row and queue saved together | Yes, one write | **Yes** | Yes | **No**, not across collections | Yes |
| Two tabs edit at once | **Loses edits** | 0 of 80 lost | Safe if written well | **Loses edits** | Second tab fails to open, or needs special headers |
| Other tabs update | `storage` event | Built in, 2 to 4 ms median | We write it | Built in | We write it |
| Change the shape of saved rows | By hand | **`upgrade()` per version** | By hand | **No migration step** | SQL migrations |
| Old tab after an upgrade | Erases new fields | Unsafe by default, safe with the guard | We write it | Stops, refuses writes | Not tested |
| Private window | Works | Works in all 3 engines | Works | IndexedDB works | **Fails in WebKit** |
| Unit tests | jsdom | `fake-indexeddb` | `fake-indexeddb` | Mixed | Needs a real browser |

### 1.3 Why each one loses

**Blob, improved.** We could keep unknown fields and add a lock around writes. It would still rewrite everything on each edit and share 5 MiB with the event cache. MDN gives 5 MiB per origin for localStorage, and disk-based limits in gigabytes for IndexedDB ([MDN, storage quotas](https://developer.mozilla.org/en-US/docs/Web/API/Storage_API/Storage_quotas_and_eviction_criteria)). R02 leaned towards keeping the blob. The results in Part 5 (A) are why I do not.

**idb plus zustand or TanStack Query.** A sound second choice. It saves about 31 KB, but we would write and test the cross-tab signal, live queries, version guard and upgrade steps. TanStack Query adds nothing here: it manages server data, and this data has no server when signed out.

**TanStack DB.** R02 covered the localStorage and SQLite options. The 1.0 RC also has an IndexedDB collection in its core package, so I tested that too. It is the closest rival, and it still does not fit:

- Its docs say separate collections "do not form one atomic IndexedDB transaction" ([IndexedDB collection](https://github.com/TanStack/db/blob/main/docs/collections/indexed-db-collection.md)). A checklist item could be saved without its queue entry, and would then never sync.
- Two tabs changing different fields of one record lost 24 or 25 of 50 edits in every engine, checked on disk.
- Its docs describe no way to change existing rows. With SQLite storage, raising `schemaVersion` on local-only data threw an error in Chromium and Firefox. The only offered way out is a reset, which deletes the rows ([SQLite guide](https://github.com/TanStack/db/blob/main/docs/guides/sqlite-persistence.md)).
- npm's `latest` tag still points to a release candidate.

**SQLite on OPFS.** Sharing the mobile Drizzle schema sounds attractive, but:

- With the `opfs-sahpool` mode, the second tab failed to open the database in Chromium and Firefox. SQLite documents this ([SQLite, persistence](https://sqlite.org/wasm/doc/trunk/persistence.md)).
- The `opfs` mode allows several tabs, but needs the COOP and COEP headers. INFER: those headers can break sign-in popups and school logos loaded from other sites.
- In a private-style WebKit window it failed with `UnknownError`. The same build worked with a normal profile. IndexedDB worked in both.
- INFER: the schema is the least useful thing to share. Mobile migrations rely on `.sql` files inlined by Babel, and table definitions are not where the two apps drifted. The rules are.

### 1.4 Safari and private windows

- Safari deletes all script-written storage after 7 days of Safari use without a click, tap or key press on the site. This covers localStorage and IndexedDB alike ([WebKit](https://webkit.org/tracking-prevention/)). **Dexie makes this neither better nor worse.** An account is the only real answer on the web.
- Web apps added to the Home Screen are exempt (same page).
- The app already calls `navigator.storage.persist()` (`store/workspacePersistence.ts:233`). I found no WebKit statement that it lifts the 7-day rule, and secondary sources say it does not. Treat it as no protection.
- In a private window, data goes when the window closes. Accept it, as R06 F7 does.

### 1.5 Where it sits in the code

`GUIDELINES.md` (frontend-shared 1.6.0) puts UI state in Zustand and server state in React Query, and forbids mirroring server data into Zustand. The student's own data is neither. Today's store already bends the rule, since it keeps fetched events in Zustand (`eventCache`). The move fixes that.

| Data | Place |
| --- | --- |
| Calendars, subject rules, exam marks, hidden rules, personal events, checklists | Dexie, `data/local/` |
| Fetched school events | Dexie, `cache` table, safe to delete |
| Queue, frozen batch, cursor | Dexie, same database |
| View mode, sidebar open | Zustand and localStorage, as today |
| Fetching the feeds | React Query, as today, writing to `cache` |

Only `data/local/` imports Dexie. Hooks in `business/` read through it. `useWorkspaceEvents` (`business/useWorkspaceEvents.ts:16`) stays the one place every view reads from, so views barely change.

**A trap to plan for.** IndexedDB answers later than localStorage. Opening and reading everything took 23 to 111 ms, against 4 to 50 ms for the blob (noisy, machine under load). During that time there are no calendars, and `hasCalendars` (`components/CalendarWorkspace/CalendarWorkspace.tsx:48`) would show the welcome screen to someone who has some. The store needs an explicit "loading" state from day one.

If IndexedDB cannot open, use an in-memory adapter and say that nothing will be kept. Today this case is silent.

---

## Part 2. Online-only or a local queue

### 2.1 The case for online-only (R06)

- The browser never holds the only copy of a signed-in edit.
- Fewer states to explain. "No network, no edit" is honest and simple.
- No unsent data left on a library computer.
- No old edit arriving three weeks later from a forgotten laptop.

These are fair points. The first and last do not go away with a queue.

### 2.2 The case for a queue (R01, R03)

- Signed out, every edit must be written locally. So local writes, the store and its upgrades exist in both designs.
- Online-only adds a second way to write, with its own waiting state, error state, undo and disabled state, for every kind of data.
- The student gets worse behaviour by signing in: an edit that worked offline yesterday is refused today. That is an odd reward for creating an account.
- Mobile needs the queue anyway, so the hard logic is written and tested once.

### 2.3 Concrete situations

| Situation | Online-only | Queue |
| --- | --- | --- |
| Lecture hall, weak Wi-Fi, ticks a task | Waits, then may fail and undo | Instant, sent when it can |
| On a train, adds a dentist appointment | Refused | Saved, sent later. OBSERVED in 3 engines |
| Ticks a task and closes the tab at once | **Fine.** 10 of 10 requests arrived | Fine, 10 of 10 |
| Two tabs open | Fine | Fine with a lock: one batch sent, no duplicate |
| Tab closed while sending | Student cannot know if it worked | Next tab resends the same batch, the server recognises it |
| Offline edit in Safari, then away for over a week of use | Refused, so the student knows | **Edit lost silently** |
| Library computer, forgets to sign out | Cached data stays | Cached data and maybe unsent edits stay |
| Signs out with unsent edits | Cannot happen | Needs one question |
| Laptop closed for 3 weeks with an unsent edit | Cannot happen | Old edit arrives late and wins on that field |

Row 3 went against my expectation. I thought closing the tab would lose online-only edits. With a simulated 2-second delay in Chromium it did not. **Do not use that as an argument for the queue.**

### 2.4 Cost

INFER, non-test lines, web only:

| | Online-only | Queue with the shared client |
| --- | --- | --- |
| Write path | 250 to 400: a second path for about 7 kinds of data | 0: same path as signed out |
| Storage adapter, lock, triggers, transport | 50 to 100 | 150 to 250 |
| Status and sign-out question | 50 to 80 | 80 to 120 |
| **Total** | **350 to 580** | **230 to 370** |

The queue is only cheaper because mobile pays for the core. If mobile did not need one, R06 would be right.

### 2.5 Decision: the middle way

One shared sync client, one write path, online first with a safety net:

1. Every edit, signed in or not, goes through one function that writes the record. Signed in, it also writes the queue entry in the same transaction.
2. The web tries to send at once. Also on tab visible, on network return, and on the existing refresh timer.
3. One tab sends at a time, using a Web Lock named after the account.
4. If something is still unsent after a few seconds, show one quiet line: "Enregistré dans ce navigateur, pas encore envoyé". Nothing when all is well.
5. Sign-out with unsent edits tries to send first. If that fails, it asks.
6. Sign-out deletes the account database. Local data joins an account only after a question (R06 A9).

Web Locks have worked in all major browsers since March 2022 and need HTTPS ([MDN](https://developer.mozilla.org/en-US/docs/Web/API/Web_Locks_API)).

**What stays unsolved:** an offline edit in Safari that is never sent within the 7-day rule is lost. Line 4 is the only warning. A late edit from a forgotten laptop wins on its field, which is the same policy as on mobile.

---

## Part 3. Sharing code between mobile and web

### 3.1 What sibling repos do

- **The sister app is the model.** `packages/client-core` ships TypeScript source through `exports`, is used by both its Expo app and its web app, and "depends on neither React, React Native nor the DOM" (its README). A test checks its manifest for React. Its Expo range is `~58.1.0`, the same as ours (`mobile/package.json:18`), and its Metro config has no special setting for the package.
- **Quest has no Expo app.** It is still a good example of a pure core with a storage interface.

### 3.2 What goes in the package

| Rule | Today | Move in |
| --- | --- | --- |
| Subject key and text cleaning | `mobile/src/features/subject-customization/data/normalize.ts`, a second copy in `calendar/data/exam-overrides.ts`, a third in web `business/subjectOverrides.ts` | Slice 1 |
| Exam detection | Mobile 421 lines, web 308. The web header says it mirrors mobile "verbatim" (`business/examDetection.ts:3`), but it lacks jury, khôlle, devoir, concours and the personal-event exception | Slice 1 |
| Limits | Calendar name is 100 on rename (`data/calendarSchemas.ts:12`) and 120 in the store (`store/workspacePersistence.ts:60`). Personal events have no limit on mobile | Slice 1 |
| Hidden filter, exam and hide resolution | `calendar/data/hidden-filter.ts` | Slice 3 |
| Personal event defaults and checks | `personal-events/form/{defaults,build,validate}.ts` | Slice 4 |
| Checklist owner key and order | `event-checklists/data/owner-uid.ts` | Slice 5 |
| Sync: edit, freeze, settle, retry | Does not exist | Slice 7, or with mobile sync |

### 3.3 What stays separate

Storage adapters, screens, translations, sign-in, sync triggers, notifications, and the generated API clients. The task grouping code (`tasks-hub/data/selectors.ts`) is pure, but only mobile uses it, so leave it there.

### 3.4 Shape

```text
client-core/                      @timecalendar/client-core
  package.json                    private, "exports" to ./src/<area>/index.ts
  tsconfig.json                   lib ES2023, no DOM, strictest flags of both apps
  src/subjects  src/exams  src/limits  src/hidden
  src/personalEvents  src/checklists  src/sync
  src/package.spec.ts             fails if react, react-native or a storage library appears
```

The sync part depends on two small interfaces. This is what I ran in the prototype:

```ts
export interface SyncStore {
  // Atomic: all of fn, or none of it.
  tx<T>(fn: (tx: Tx) => Promise<T>): Promise<T>
}
export type Transport = (request: { cursor: number; batch: Batch | null }) => Promise<Reply>
```

Mobile implements `SyncStore` with Drizzle, web with Dexie (12 lines in the prototype), and tests with a Map.

### 3.5 Files to change

| File | Change |
| --- | --- |
| `pnpm-workspace.yaml` | Add `client-core` |
| `mobile/package.json`, `web/package.json` | `"@timecalendar/client-core": "workspace:*"` |
| `web/vite.config.ts:38` | Add to `ssr.noExternal` |
| `web/Dockerfile:20-26`, `web/Dockerfile.dockerignore:8-10` | Copy and allow the folder |
| `.github/workflows/ci-build-deploy.yml:108` | Add `client-core/` to the web paths, and a job that tests the package |
| `.github/workflows/ci-mobile.yml:11` and lines 80, 165, 231, 267 | Add the path. Change `--filter mobile` to `--filter "mobile..."` |
| `.github/workflows/ci-mobile-e2e.yml:147,275` | Same filter change |
| `.github/workflows/mobile-ota.yaml:9,92` | Add the path and change the filter |
| Root `package.json` | Add to `typecheck`, `lint:check`, `format:check`, `test` |

**The easy one to miss is `mobile-ota.yaml`.** It only watches `mobile/**`. A rule fixed in `client-core/` would reach the web and never reach phones.

### 3.6 Limits of sharing

- **No `\p{…}` in regular expressions.** Mobile avoids them because of Hermes (`mobile/src/features/calendar/data/exam-detection.ts:19`). Add a lint rule or a test.
- **No zod in the shared rules.** Mobile does not have it. Export constants and plain functions; the web wraps them in its zod forms.
- **The server should not import the package.** INFER: it is a CommonJS build and would need a compile step. The server stays the authority on limits, and a test compares the package's limits with the OpenAPI file.

---

## Part 4. Web parity in slices

### 4.1 What "full parity" should mean

> Anything a student writes or marks on one client can be seen, changed and undone on the other.

That covers calendars, subject styles, exam marks, hidden events, personal events and checklists.

### 4.2 What to exclude

| Mobile feature | Exclude? | Why |
| --- | --- | --- |
| Widgets | Yes | They belong to the phone's home screen. There is no web equivalent |
| Reminders | Yes | They need web push, a service worker and a permission prompt. The phone already reminds, so students would get two. Reminder settings are per device |
| Activity | Yes | It is a history of feed changes, not something the student wrote. Own project |
| Tasks hub | Yes, for now | It is a view over data that slice 5 already shows. Hub and quick add are 1,000 to 1,380 lines, about a quarter of all parity work |
| Search | Nothing to build | The web has `CourseSearchDialog`. It reads the same event list, so it follows on its own |

If one exclusion is reversed, it should be the tasks hub. It is the one students would miss.

### 4.3 The slices

Line counts come from R03 section 9, regrouped (INFER). The web has no date picker library. Native date and time inputs in MUI fields are enough.

| # | Slice | What the student gets, without an account | Size | New lines |
| --- | --- | --- | --- | --- |
| 1 | Shared rules | The web spots the same exams as the phone | S | 50 to 100 |
| 2 | Safe store | Two tabs stop erasing each other. Full storage is no longer silent. Calendar colours can be changed | L | 730 to 1,060 |
| 3 | Hide events | Hide one session or a whole course, undo, manage the list | M | 660 to 960 |
| 4 | Personal events | Add a dentist appointment. The site also becomes useful with no school calendar | L | 1,070 to 1,580 |
| 5 | Checklists | Tasks on any event, "2/5" on the tile | L | 530 to 720 |
| 6 | Orphans | Find tasks and hidden rules whose class left the calendar | M | 150 to 200 |
| 7 | Sign-in and sync | Same data on phone and computer | L | Sync client: 230 to 370, screens extra |

Slices 1 to 6: **about 3,200 to 4,600 lines**, plus tests. R03's total of 4,200 to 6,000 includes the hub.

### 4.4 Screens, design pieces and server work

| # | Screens | Already there | To add to `design/` | Server |
| --- | --- | --- | --- | --- |
| 1 | None | | | None |
| 2 | Colour choice in the sidebar, storage warning, "reload" notice for old tabs | `EventColorChip`, `StatusBadge`, `Toaster` | None | None |
| 3 | Options menu entry, scope dialog, manager sheet, sidebar button with count | `SessionScopeDialogUI`, `ResponsiveSheet`, `EmptyState`; `SubjectsManagerSheet` as a pattern | Sectioned list | None |
| 4 | Form sheet, details variant, "New event" button, click on an empty slot, list sheet, welcome screen entry | `ResponsiveSheet`, `AppButton`; `SubjectEditorSheet` as a pattern | Date-time field | None |
| 5 | Checklist in event details, tile badge | `StatusBadge`, `EventTilePreview` | Checklist row | None |
| 6 | One sheet: "Plus dans ton agenda" | Sectioned list, checklist row | None | None. Better with a "calendar gone" status later |
| 7 | Account entry, sync line, sign-out dialog | Shared auth runtime in frontend-shared | None | Accounts, sync endpoint, deletion |

Notes:

- Slice 4 can be cut in two: create, edit and delete first, then slot click and list. Clicking a slot needs FullCalendar's interaction plugin ([docs](https://fullcalendar.io/docs/dateClick), checked by R03).
- Slice 4 must replace the `hasCalendars` gate (`CalendarWorkspace.tsx:48-96`), or a student with only personal events sees the welcome screen.
- Slice 5 starts with "move up" and "move down". Dragging can wait, and buttons are needed for keyboards anyway.
- Raise the limit of 12 calendars (`store/workspaceReducers.ts:16`) before slice 7. An account with 13 must not fail on the web.

### 4.5 The cost of shipping before sync

R09 warns that parity without sync creates a second set of edits. It is right: a student who adds the same exam on both devices will see it twice after signing in. I would still ship slices 1 to 6 first, because they help students who will never have an account. Two conditions:

- The page says where data lives: "Enregistré dans ce navigateur". No suggestion to sign in.
- Joining an account asks first. Hidden rules and exam marks merge by natural key. Personal events cannot, so identical ones (same title, start and end) should be offered as duplicates.

---

## Part 5. Prototype

### 5.1 Setup

- Code in [`X03-web-store-and-parity/`](X03-web-store-and-parity/README.md). Nothing was installed in the repo.
- Chromium 159, Firefox 159 and WebKit 27.2 through Playwright 1.65.2.
- "Shipped store" means the real `store/calendarStore.ts`, bundled unmodified from the reference checkout.

### 5.2 Results

| Test | Chromium | Firefox | WebKit |
| --- | --- | --- | --- |
| **A1** Shipped store: new fields after an old tab toggles its sidebar | Erased | Erased | Erased |
| **A2** Shipped store: simultaneous edits of different subjects, lost | 40 of 80 | 40 of 80 | 39 of 80 |
| **A3** Shipped store: edit when storage is full | In memory, not on disk, no error | Same | Same |
| **B1** Dexie default: old tab writes after an upgrade | **Succeeds, erases the new field** | Same | Same |
| **B2** Dexie with the guard | Refused, row intact | Same | Same |
| **B3** Old tab refuses to close | New tab still waiting after 3 s | Same | Same |
| **C1** Other tab repaints, median and max | 2 and 10 ms | 4 and 28 ms | 4 and 25 ms |
| **C2** Dexie: simultaneous edits of one record, lost | 0 of 80 | 0 of 80 | 0 of 80 |
| **C3** Both tabs sync at once | 1 batch, 0 duplicates | Same | Same |
| **C4** Tab closed after the server applied its batch | Other tab resends the same id, nothing lost | Same | Same |
| **C5** Edit offline, close, reopen online | Arrives | Arrives | Arrives |
| **D1** SQLite `opfs-sahpool`, second tab | Fails | Fails | Private-style window: first tab fails too |
| **D2** TanStack localStorage, simultaneous inserts, lost | 40 of 80 | 26 of 80 | 40 of 80 |
| **D3** TanStack SQLite, local-only, version 1 to 2 | Throws | Throws | Could not open |
| **E1** Sign-out deletes the database, other tab open, Dexie default | **Other tab recreates it and writes** | Same | Same |
| **E2** Same with the guard | Refused, nothing left | Same | Same |
| **H** Import the blob while a shipped tab keeps editing | Both sides' edits kept | Same | Same |
| **J** TanStack IndexedDB: simultaneous edits of one record, lost on disk | 24 of 50 | 25 of 50 | 24 of 50 |

### 5.3 The riskiest claim: an old tab after an upgrade

Raw output, Chromium:

```text
[chromium] guard=none (Dexie default)
  new tab: opened v2 in 29ms
  old tab: old tab write SUCCEEDED, verno 1
  old log: 414ms versionchange 10 -> 20 | 414ms close
  rows now: [{"id":"p1","title":"Dentiste 9h","start":"2027-01-05"}, {"id":"p2","title":"From old tab",...}]

[chromium] guard=stale
  new tab: opened v2 in 30ms
  old tab: old tab write refused: DatabaseClosedError
  rows now: [{"id":"p1","title":"Dentiste","start":"2027-01-05","location":"added-by-v2"}]
```

In the first case `location`, added by version 2, is gone. Dexie closes the old connection, then opens it again on the next query. Its docs say that since 4.0.1 it will "silently adapt to the installed version" instead of failing ([Dexie.VersionError](https://dexie.org/docs/DexieErrors/Dexie.VersionError)). They also advise reloading the page on this event ([versionchange](https://dexie.org/docs/Dexie/Dexie.on.versionchange)).

The guard:

```ts
db.on("versionchange", () => {
  db.close({ disableAutoOpen: true }) // the default would reopen on the next query
  markPageStale() // covers the page: "TimeCalendar a été mis à jour. Recharger"
  return false // we handled it, skip Dexie's own handler
})
```

- The same event fires when another tab signs out and deletes the database. Then the page should go to the signed-out view.
- Do not reload by itself while a form has unsaved text.
- Write single fields with `update()`, not whole records with `put()`. It limits the damage if a guard is ever missed.

**E1 is a privacy problem.** On a shared computer, a second open tab would bring the account database back after sign-out.

### 5.4 Leaving the blob

Tabs of today's release will be open on release day. They only know the blob and cannot be changed. The import that worked:

1. Take a Web Lock, so two new tabs do not import twice.
2. Read the blob. If it is missing or unreadable, do nothing. Never treat "missing" as "deleted".
3. Compare with the blob as it was at the last import, saved in Dexie. Apply only what changed.
4. Repeat at each start and on each `storage` event for that key.
5. Never write to the blob.

```text
chromium H1 two new tabs import at once, rows written by each: 4 0 rows: 4
chromium H2 after edits on both sides: {"name":"Renamed in old tab","color":"#123456",
  "keys":["cal/…","cal/…","personal/p1","subject/maths","subject/physique"]}
chromium H3 import again: 0 changes
chromium H4 blob removed, import again: 0 changes, rows 5
```

The colour changed in the new tab and the name changed in the old tab both survived. This also covers a rollback: the old release finds its blob as it was, and its later edits are picked up when we go forward again.

### 5.5 One core, two databases

The same 71-line core ran on `node:sqlite`, standing in for expo-sqlite, and on Dexie, both syncing with one mock server. 20% of requests and 20% of answers were lost, with edits made while a request was in flight.

```text
{ runs: 300, edits: 4997, lostReq: 626, lostRes: 615, duplicateBatchesAnswered: 446, diverged: 0 }
control, queue cleared at the wrong moment:
{ runs: 100, edits: 1695, lostReq: 196, lostRes: 200, duplicateBatchesAnswered: 136, diverged: 76 }
```

The test checks that both clients and the server end up equal. It does not check that the winner is the one a student would want. It covers no deletions and no "start again from zero" answer from the server.

The package, as TypeScript source, also loaded and passed one test under mobile's `jest-expo` preset.

---

## What I could not check

- **Real Safari**, on a Mac or iPhone, including the 7-day deletion itself.
- **Metro.** I did not bundle the package with it. I rely on the sister app, which does this with the same Expo range.
- **mobile's own `jest.config.js`.** I used its preset, not its custom resolver.
- **A crashed browser.** I closed tabs; I did not kill the process.
- **expo-sqlite and Drizzle** with this core. `node:sqlite` is only a stand-in.
- **How often** students have two tabs open, or edit offline on the web. I found no data on it.
- **The `opfs` mode of SQLite** with COOP and COEP headers.

## What would change my mind

- **On Dexie:** a strict page weight limit. Then `idb`, with our own guard and cross-tab signal.
- **On TanStack DB:** a stable 1.0 with one transaction across collections and row migrations.
- **On the queue:** mobile sync being dropped or delayed far beyond the web. Then the web would pay for the core alone, and online-only becomes cheaper.
- **On the queue, second:** real numbers showing that most web use is on shared computers.
- **On the shared package:** Metro failing on it in our app. Then build it to JavaScript first, as `mobile-shared` does.
- **On leaving out the hub:** students asking for it once checklists are on the web.

## Open questions

| # | Question | My default |
| --- | --- | --- |
| 1 | Queue or online-only for signed-in web edits? | Queue, through the shared client |
| 2 | Is the tasks hub part of "web parity" for the owner? | No. Checklists in event details, plus the orphans list |
| 3 | Ship parity slices before sync exists? | Yes, with "Enregistré dans ce navigateur" |
| 4 | Package name and place? | `client-core/` at the root, `@timecalendar/client-core` |
| 5 | How long to keep reading the old blob? | Two releases or two months, whichever is later |
| 6 | What does an old tab do after an update? | Covers the page and offers a reload. Never reloads by itself |
| 7 | Same personal event on both devices at first sign-in? | Offer to merge when title, start and end match |
| 8 | Who builds the sync core first, web or mobile? | Mobile, in `client-core/`. The web adds its adapter in slice 7 |

## Appendix: running the prototype again

The code is in [`X03-web-store-and-parity/`](X03-web-store-and-parity/README.md), without the browsers (about 1 GB). Run `. ./wkenv.sh`, then:

| Tests | Command |
| --- | --- |
| A, B, C, E, H | `node a-blob.mjs`, `b-upgrade.mjs`, `c-tabs.mjs`, `e-signout.mjs` or `h-migrate.mjs`, followed by `chromium`, `firefox` or `webkit` |
| D, J, private windows | `node d-stores.mjs`, `j1-disk.mjs` or `i-opfs-ctl.mjs`, same argument |
| Tab closed at once | `node f-online.mjs` |
| Shared core and its control | `node core-node.mjs 300` and `node core-ctl.mjs 100` |
