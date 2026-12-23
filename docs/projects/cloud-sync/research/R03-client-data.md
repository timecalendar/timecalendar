# R03. Our clients as they are: what user state exists, where, and what sync needs from it

Checked on 2026-12-23 against origin/main `02f4ed27` (worktree `sync-planning-ref`).

## Summary

1. A student's own data is small: 7 kinds of records (calendars, subject rules, hidden events, exam marks, personal events, checklist items, a few preferences). Everything else on the device is a cache or a device setting.
2. Mobile keeps 4 of those 7 in SQLite and 3 in MMKV. Hidden events and exam marks are whole JSON blobs with no timestamps: they must become rows before anything can merge.
3. Web keeps everything in one localStorage JSON blob with no version and no timestamps, and has no hidden events, personal events or checklists at all.
4. Two devices that import the same feed get the same event UIDs (except on feeds that send random ones), so state keyed by UID or by title merges across devices. Calendar ids and tokens are not the same: every import creates a new server calendar.
5. UIDs are not stable everywhere: some feeds send new ones on every fetch, and UIDs we generate change when a class moves or is renamed. Hides, exam marks and checklists are already lost that way today, on one device.
6. Removing a calendar on a phone hard-deletes it on the server for everyone who holds the token, and since 11 December a nightly job does the same after 365 days without use. Neither client handles a vanished calendar properly.
7. Capture local changes in the mobile repository functions, writing an outbox row in the same SQLite transaction. Change listeners, the session extension and store subscriptions are not suitable for capture.
8. Applying a remote change is mostly free on mobile: screens, search, widgets and reminders re-read SQLite when a table changes. Two spots need care: a checklist line being typed, and widgets and reminders, which only update when the app runs.
9. Web parity is a real project: about 4,400 to 6,300 lines of new non-test code on a 10,700-line calendar module, about 40% of it for checklists and the tasks hub. localStorage is no longer adequate; user data should move to IndexedDB.
10. Sync per field for calendars, subjects and checklist items; per key for hidden events and exam marks; per record for personal events. Do not sync notification, reminder, layout or cache state.

---

## How to read this

- **OBSERVED**: read in the code at the commit above, with `path:line`. **INFERRED**: my reasoning from that code. **NOT CHECKED**: listed in [section 12](#12-what-i-could-not-check).
- Paths are relative to the repo root. Where a section says "files under X", shorter paths in that section are relative to X.
- I ran no app, test or build. Every statement about runtime behaviour comes from reading code.
- Sizes are lines of code and S / M / L, not durations. S is under 150 non-test lines, M is 150 to 500, L is above 500.

Contents: [Recommendations](#recommendations-ranked-by-confidence) · [1 Per type](#1-what-to-sync-per-data-type) · [2 Mobile inventory](#2-mobile-inventory) · [3 Web inventory](#3-web-inventory) · [4 Event identity](#4-event-identity-and-how-stable-it-is) · [5 Two devices, same feed](#5-two-devices-importing-the-same-feed) · [6 Capturing changes](#6-capturing-local-changes) · [7 Applying remote changes](#7-what-happens-when-a-remote-change-is-applied) · [8 Moves, migrations, reset, backup](#8-mmkv-to-sqlite-migrations-reset-and-backup) · [9 Web parity](#9-web-parity-screen-by-screen) · [10 localStorage](#10-is-localstorage-still-adequate) · [11 Bugs and hazards](#11-bugs-and-hazards) · [12 Not checked](#12-what-i-could-not-check) · [Change my mind](#what-would-change-my-mind) · [Open questions](#open-questions)

---

## Recommendations, ranked by confidence

### High confidence

**H1. Give every user record a key, a timestamp and a tombstone before writing any sync code.** Today deletes are hard everywhere, and only subject overrides, checklist items and (in effect) personal events carry a last-modified date. Without tombstones, a record deleted on the phone comes back from the tablet.

**H2. Move hidden events and exam marks from MMKV blobs to SQLite rows, one row per key.** They are sets and tri-state maps stored as one JSON value. Two devices that each add one entry would overwrite each other. This refactor is useful without sync and can ship first.

**H3. Capture mobile changes inside the repository functions, with the outbox row in the same transaction.** Only four repositories write user data to SQLite, and lint already bans raw database access elsewhere. See [section 6](#6-capturing-local-changes).

**H4. Separate "remove from my list" from "delete on the server" before accounts exist.** `mobile/src/features/calendar-sources/data/user-calendars/actions.ts:34-53` hard-deletes the server calendar. With an account, that would wipe the calendar on the student's other devices. Sign-out with "remove data from this phone" must never go through this function either.

**H5. Exempt account-linked calendars from the 365-day purge, or store the feed URL with the account so the calendar can be recreated.** The purge is `server/src/modules/data-retention/repositories/data-retention.repository.ts:14-42`.

**H6. Dedupe calendars inside an account, on the server, by normalised feed URL plus school.** Clients cannot do it: `CalendarForPublic` has no URL. Do not merge calendar rows between different students.

**H7. Put the shared rules in one workspace package used by mobile and web:** subject-key normaliser, exam detector, UID cleaning, tri-state resolution. Web's copy of the exam detector has already drifted ([section 4.5](#45-the-same-rule-written-several-times)).

**H8. Do not sync** notification settings and tokens, class reminders, onboarding flags, zoom, view, startup tab, recent searches, activity cache, event cache, tablet workspace state.

**H9. On web, move user data out of the single localStorage blob.** An older tab that does not know a new field rewrites the blob without it. See [section 10](#10-is-localstorage-still-adequate).

**H10. Keep credentials, device id and sync cursor out of the backed-up storage, or detect a restore.** iCloud and Android backup copy the whole SQLite and MMKV folders to the new phone.

### Medium confidence

**M1. Store a content fingerprint (normalised title, start, end) next to every UID-keyed record,** and match by fingerprint at read time when the UID is gone. This fixes data loss that happens today and does not need sync. Preferably the server computes the fingerprint once and sends it with each event.

**M2. Replace the checklist `order` integers with fractional order keys.** Today one move or delete rewrites every sibling row and its `updatedAt`, which would look like an edit of the whole list to a last-writer-wins merge.

**M3. Sync personal events per record, not per field.** The form saves the whole event at once, and start and end must stay consistent. Per field would allow an end from one device before a start from another.

**M4. Treat calendar name, colour, visibility and order as account-level fields on a membership record,** not as fields of the server calendar row.

**M5. Pull on app launch, on return to foreground after 5 minutes, and on network regained; push a few seconds after a change.** The code has an idiom for each. The owner asked for no real-time.

**M6. Web: IndexedDB with one record per item.** Dexie is a good fit because its change events cross tabs and a schema upgrade closes old tabs. The library choice depends on the engine picked by the other lenses.

### Lower confidence

**L1. Sync display preferences (theme, language, timezone, show weekends) later, if at all.** They are cheap but surprising when a laptop changes a phone. My default is no in the first version.

**L2. Sync the activity "last read" watermark with a max merge.** Correct and tiny, but web has no activity screen, so the only gain is phone plus tablet.

**L3. Restrict sync to a student's current calendars.** Not needed for volume: user records are small.

---

## 1. What to sync, per data type

"Stamp" is the last-modified date today. "First sign-in" is what to do when both sides already have data.

| Data | Verdict | Granularity | Key | Stamp today | Delete today | First sign-in merge |
| --- | --- | --- | --- | --- | --- | --- |
| Calendar in my list | **Sync** | record exists or not | server calendar id, deduped per account by URL + school | none | hard, plus server delete | union, then dedupe |
| Calendar name | **Sync** | field | same | none (server value wins on each sync) | n/a | latest |
| Calendar visibility | **Sync** | field | same | none | n/a | account value wins, else local |
| Calendar colour | **Sync** | field | same | none (web only, no UI to change it) | n/a | account value wins |
| Calendar order | **Sync** | field, fractional key | same | none (no reorder UI on either client) | n/a | account order, new ones last |
| Subject title, colour, emoji, note | **Sync** | **per field** (4) | normalised title | mobile yes, web no | hard | per field, latest; a note never loses to an empty value |
| Hidden event, one session | **Sync** | **set element** | UID + fingerprint | none | value removed from a list | union |
| Hidden event, all sessions | **Sync** | **set element** | normalised title | none | value removed from a list | union |
| Exam mark, one session | **Sync** | **tri-state per key** | UID + fingerprint | none | value removed from a list | latest, else account |
| Exam mark, whole subject | **Sync** | **tri-state per key** | normalised title | none | value removed from a list | latest, else account |
| Personal event | **Sync** | **record** | its own UID | `exportedAt` in effect | hard | union by UID |
| Checklist item | **Sync** | **per field** (text, checked, order) | item uuid | yes | hard | union by uuid |
| Activity last read | Optional, later | one value, max | account | `lastReadAt` (server time) | n/a | max |
| Theme, language, timezone, show weekends | Optional, later | field | setting name | none | n/a | ask nothing, keep device |
| Class reminders | **Do not sync** | | | | | device alarm and OS permission |
| Notification prefs, FCM token journal | **Do not sync** | | | | | tied to one device's push token |
| Calendar view, zoom, startup tab (phone and tablet variants) | **Do not sync** | | | | | depends on screen size |
| Onboarding flags, changelog seen, legacy import state | **Do not sync** | | | | | but see note 1 |
| Recent searches, feedback email, school selection | **Do not sync** | | | | | low value, private |
| Feed events, activity log, widget snapshot, query cache | **Do not sync** | | | | | rebuilt from the server |
| Tablet workspace state | **Nothing to sync** | | | | | memory only |

Notes:

1. When sync brings calendars to a fresh install, set `onboarding.firstLaunchHandled`, or the student sees the "import your calendar" flow with calendars already there (`mobile/src/features/onboarding/store/first-launch.ts`).
2. Keys that are natural (UID, normalised title) merge by themselves when two devices signed out for months finally meet. Keys that are random (personal events, checklist items) can only be unioned. The one good surprise: two phones cloned by an OS backup share the same random ids, so they also merge by id. For those, take the latest version. The strategy doc keeps both copies when content differs, which would give a student with a restored phone a duplicate of every event they have edited since.
3. One tap can change several records. "Not an exam, all sessions" writes the subject rule and clears the session rule (`mobile/src/features/calendar/data/exam-overrides-store.ts:43-50`). Those changes must travel together in one push.
4. Deleting a personal event deletes its checklist in the same transaction (`mobile/src/features/personal-events/data/repository.ts:102-110`). The sync form is one tombstone per row, written together.

---

## 2. Mobile inventory

### 2.1 The two stores

| Store | Seam | Notes |
| --- | --- | --- |
| SQLite `timecalendar.db` through Drizzle | `mobile/src/db/index.ts:42-68` | change listener enabled (42-44), busy timeout 5 s (48), no WAL pragma. Importing drizzle or expo-sqlite outside `mobile/src/db` is a lint error. |
| MMKV, one instance | `mobile/src/storage/index.ts:25-223` | 37 named keys (27-67), each classified for environment reset (75-116). Importing react-native-mmkv elsewhere is a lint error. |

Both seams are clean. That is the main asset we have: every user write goes through a small set of known functions.

### 2.2 Calendars

Files under `mobile/src/features/calendar-sources/`.

- **Schema** `user_calendars` (`mobile/src/db/schema.ts:101-110`): `id` primary key (the server calendar id), `token`, `name`, `school_name`, `school_id`, `last_updated_at`, `created_at`, `visible` (default true).
- **Missing**: colour, order, `updated_at`, unique index on `token`.
- **Order**: `findAll` has no ORDER BY (`data/user-calendars/repository.ts:14`), so the list shows SQLite row order. No reorder UI.

| Write | Where | Effect |
| --- | --- | --- |
| Add from URL | `data/user-calendars/add-calendar.ts:96-109` | POST, then GET by token, then `upsert` |
| Add from token | `data/user-calendars/add-from-token.ts:21-25` | GET by token, then `upsert`. Used only by a dev route, but it is exactly the primitive needed to adopt a calendar from an account. |
| Upsert | `data/user-calendars/repository.ts:44-50` | writes every column |
| Show / hide | `data/user-calendars/repository.ts:64-69` | one column |
| Rename | `data/user-calendars/rename.ts:37-87` | needs network; PATCH on the server, then local |
| Name convergence | `data/user-calendars/repository.ts:88-100`, called by `mobile/src/features/calendar/data/sync/sync.ts:123-133` | server name wins at every sync |
| Remove | `data/user-calendars/actions.ts:34-53` | write-ahead list of tokens in MMKV, hard delete of the row and its events, then server delete |

Readers: calendar window, Home, search, tasks hub, activity, widgets, reminders, push subscription.

What removal leaves behind: checklists, hidden UIDs and exam marks for that calendar's events stay (`data/user-calendars/repository.ts:55-60` deletes only events and the row). That is right for undo or re-import, but these rows become invisible orphans.

`fromCalendarForPublic` sets `visible: true` (`data/user-calendars/types.ts:72-83`). Any path that re-upserts an existing calendar un-hides it. The code comments show the sync path avoids this on purpose; an account sync path must avoid it too.

### 2.3 School events (cache)

- `calendar_events` (`mobile/src/db/schema.ts:153-175`): `uid` is the primary key, `user_calendar_id` is a soft reference.
- Every sync drops and rewrites the whole table in one transaction (`mobile/src/features/calendar/data/sync/repository.ts:58-76`, 100-119).
- Not user data. It matters because four kinds of user state point to its `uid` or title (subject rules, hidden events, exam marks, checklists).
- Sync runs once at launch, then on return to foreground **only if the last attempt failed** (`mobile/src/features/calendar/data/sync/startup.ts:29-36`). There is no "refresh on return" for a phone left open for days.

### 2.4 Subject customisation

Files under `mobile/src/features/subject-customization/`.

- **Schema** `subject_overrides` (`mobile/src/db/schema.ts:349-357`): `normalized_key` primary key, `raw_title`, `custom_title`, `custom_color`, `emoji`, `note`, `updated_at` not null. The comment at line 345 says the stamp was added for a future last-writer-wins sync.
- **Key**: normalised feed title (`data/normalize.ts:19-27`): NFC, zero-width characters removed, spaces collapsed, trimmed, lower case. Global across calendars.
- **Writes**: `upsertSubjectOverride` `data/repository.ts:25-43`, `deleteSubjectOverride` 45-51, `resetAllSubjectOverrides` 56-58, `saveSubjectOverride` 64-76. Clearing the form deletes the row (hard).
- **Readers**: every place that shows an event title or colour, through `data/apply.ts`.
- **Limits**: title 80, note 500, colour `#RRGGBB`.
- **Hazard for sync**: the memo signature is `key@updatedAt` (`data/apply.ts:52-59`). A remote merge that changes a field without changing `updated_at` would not repaint.
- **Granularity gap**: there is one stamp for four fields. Per-field merge needs one stamp per field, or a clock per field stored beside the row.

### 2.5 Hidden events

Files under `mobile/src/features/hidden-events/`.

- **Store**: MMKV `hiddenEvents.set` = `{ uidHiddenEvents: string[], namedHiddenEvents: string[] }`. No dates.
- **Keys**: event UID, or the **exact** feed title. The filter compares the raw title (`mobile/src/features/calendar/data/hidden-filter.ts:16-25`), while subject rules and exam marks use the normalised one. A feed that adds a double space un-hides the course but keeps its custom colour.
- **Writes**: `data/store.ts:36-68` (`hideByUid`, `hideByName`, `unhideUid`, `unhideName`). Each one reads the blob, changes it, writes all of it.
- **Callers**: `mobile/src/features/calendar/ui/agenda-list.tsx:785` (this session only), `mobile/src/features/home/ui/home-screen/use-home-screen-controller.ts:198` (this session only), `mobile/src/features/calendar/ui/event-details-actions.tsx:199-216` (this session or all sessions), `ui/hidden-events-screen.tsx:112-135` (un-hide, un-hide all, undo). "Un-hide all" is N separate blob writes, so a crash can leave it half done.
- **Deletes**: hard (value removed).
- **Stale entries**: a hidden UID whose event left the feed is not shown on the screen (30-37, 90-100) but stays stored forever. The student cannot see or clean it.
- Personal events are never hidden, on purpose.

### 2.6 Exam marks

- **Store**: MMKV `examOverrides.set` with four lists: `forcedUids`, `dismissedUids`, `forcedSubjects`, `dismissedSubjects`. No dates.
- **What it really is**: for each key, one of `exam`, `not an exam`, or `automatic`. Two parallel lists can represent an impossible state (a key in both) after a naive merge; one row per key with a state cannot.
- **Resolution**: session beats subject beats automatic detection (`mobile/src/features/calendar/data/exam-overrides.ts:20-27`).
- **Writes**: `mobile/src/features/calendar/data/exam-overrides-store.ts:27-68`.
- **Undo**: `restoreExamOverrides` (66-68) writes back a **whole snapshot** taken before the action (`mobile/src/features/tasks-hub/ui/tasks-hub-screen.tsx:202-203`). If a remote change lands between the action and the undo, the undo erases it.
- `normalizeExamSubjectKey` (`mobile/src/features/calendar/data/exam-overrides.ts:10-18`) is a hand copy of the subject normaliser.

### 2.7 Personal events

Files under `mobile/src/features/personal-events/`.

- **Schema** `personal_events` (`mobile/src/db/schema.ts:65-78`): `uid` primary key, `title`, `color`, `starts_at`, `ends_at`, `exported_at`, `location`, `description`.
- **Stamp**: there is no `updated_at`, but `exported_at` is set to now on every save (`form/build.ts:29`). It is a last-modified date with a misleading name. The strategy doc says personal events do not track a modification date; the column name hides that they do.
- **UID**: random, kept on edit. Imported Flutter records can carry any string up to 512 characters, sometimes with padding spaces, so the server must not require a UUID.
- **Writes**: `data/repository.ts` `upsert` 53-87, `remove` 95-111 (hard, with its checklist).
- **Form**: title (required), location, start, end, one of 8 colours, notes. No all-day, no repeat (`ui/personal-event-fields.tsx`, `form/defaults.ts`).
- **Dates** are stored as UTC instants. A student who moves time zone sees the event shift, like school events. Fine for sync.

### 2.8 Checklists

Files under `mobile/src/features/event-checklists/`.

- **Schema** `checklist_items` (`mobile/src/db/schema.ts:213-226`): `uuid` primary key, `event_uid`, `content`, `is_checked`, `order` (integer from 1), `created_at`, `updated_at` (nullable for imported rows), `deleted_at`. `deleted_at` exists only to keep imported Flutter data faithful; no code uses it to delete.
- **Owner**: `event_uid` points to a school event **or** a personal event, with no column saying which.

| Write | Where | Note for sync |
| --- | --- | --- |
| Add in event details | `data/hooks.ts:66-84` | creates an **empty row** before the student types; order = count + 1 |
| Add in tasks hub | `mobile/src/features/tasks-hub/data/hooks.ts:268-283` | order = count + 1 |
| Edit text | `data/repository.ts:43-48`, from `ui/event-checklist.tsx:350` | **one database write per keystroke**, no debounce |
| Check | `data/repository.ts:51-59` | |
| Move, drag | `data/repository.ts:67-77` | renumbers and re-stamps **every** item |
| Delete in event details | `data/hooks.ts:140-149` | hard delete, then renumber all siblings in a **second** transaction |
| Delete in tasks hub | `mobile/src/features/tasks-hub/data/hooks.ts:285-289` | hard delete, no renumbering |
| Undo in tasks hub | same file, 291-292 | re-inserts the **same uuid**, so a tombstone must be reversible |

Consequences:

- Deleting one item marks all the others as modified now. With last-writer-wins on the record, this beats a real edit made on another device a minute earlier.
- **Existing bug**: the hub delete leaves a gap and the add uses `count + 1`. Items 1, 2, 3; delete 2; add: the new item gets 3, equal to an existing one. The order between them is then undefined.
- The outbox must coalesce by (item, field), or typing "Finish chapter 4" queues 16 changes.
- Do not push a new item until it has text. The tasks hub already treats blank rows as "not a task yet" (`mobile/src/features/tasks-hub/data/selectors.ts:74-75`).

**Orphans.** `joinTasks` drops an item whose owner event is not found, hidden, or on a hidden calendar (`mobile/src/features/tasks-hub/data/selectors.ts:69-78`), and the only other place to see it is the details of that event. When the event leaves the feed or changes UID, the student's notes still exist but cannot be reached. There is no recovery screen.

### 2.9 Tasks hub, "weekly planning", tablet workspace, widgets

These were in the task list as possible new stores. None of them has one.

- **Tasks hub** (`mobile/src/features/tasks-hub/`): a view over checklists, exam marks and events. Its filter and open sections are component state.
- **"Weekly planning loop"**: only the title of commit `6f789603` (11 December 2026). It changed exam detection, the hub rows and added two tablet preferences: `settings.calendarView.regular` and `settings.calendarZoomPixelsPerHour.regular`. I found no planning data model.
- **Tablet workspace** (`mobile/src/workspace/store.tsx:19-64`): React state in memory (active section, selected event, focused day, sidebar, `checklistDrafts`). Lost on restart by design.
- **Widgets**: receive a snapshot computed from SQLite. No own state.

### 2.10 Activity

Files under `mobile/src/features/activity/data/`.

- `activity_logs` (`mobile/src/db/schema.ts:261-275`) is a rebuildable cache; `activity_state` (301-310) is one row with the unread count and `lastReadAt`.
- `lastReadAt` is a **server** timestamp. `markActivityRead` (`repository.ts:343-351`) assigns it without comparing, so an older response can move it backwards; `markActivityReadFromCache` (360-373) only moves it forward.
- Calendars added or removed are noticed by `useActivityOwnershipReconciliation` (`lifecycle.ts:186-241`), so adopting or detaching a calendar through sync needs no extra work here. Changing the id of a held calendar would drop its local history; the server sends it again.

### 2.11 Preferences and device state in MMKV

| Key | Class at reset | Verdict |
| --- | --- | --- |
| `settings.themePreference`, `settings.languagePreference`, `settings.showWeekends` | kept | optional, later |
| `settings.timezonePreference`, `settings.lastManualTimezone` | kept | optional, later |
| `navigation.startupTab`, `settings.calendarView`, `settings.calendarView.regular`, `settings.calendarZoomPixelsPerHour`, `settings.calendarZoomPixelsPerHour.regular` | kept | device |
| `classReminders.prefs.v1` | kept | device |
| `notifications.*` (10 keys) | mixed | device |
| `onboarding.firstLaunchHandled`, `onboarding.migrationSuppressed`, `legacyMigration.nativeEdits.v1`, `changelogSeenVersion` | mixed | device |
| `schoolSelection.*`, `rq.schoolSelection.cache`, `exportGuides.lkg.v1` | cleared | cache |
| `search.recentQueries`, `feedback.lastEmail` | cleared | device, private |
| `userCalendars.pendingServerDeletes` | cleared | device queue. **Missed by the strategy doc.** It is a small outbox already: tokens waiting for a server delete, drained at launch and when the network returns. |
| `hiddenEvents.set`, `examOverrides.set` | cleared | **move to SQLite, sync** |
| `backendEnvironment.*`, `dev.screenshotNowIso` | control | device |

---

## 3. Web inventory

Files under `web/src/modules/calendar/` unless a full path is given.

**One store.** Zustand `persist` writes the whole workspace to localStorage under `tc_web_workspace_v1` (`store/calendarStore.ts:134-158`). The shape is `calendars`, `preferences { view, sidebarOpen }`, `eventCache` by token, `subjects`, `examOverrides`. The adapter always reports version 0 (`store/workspacePersistence.ts:273-279`), so Zustand's versioning is not in use. Unknown top-level fields are dropped on read (199-210).

| State | Shape and key | Writes | Differences from mobile |
| --- | --- | --- | --- |
| Calendars | `SavedCalendar { id, token, name, color, visible, schoolId?, schoolName?, lastSyncedAt? }` | `store/workspaceReducers.ts`: add 72-107, rename 119-131, toggle 133-140, recolour 142-150, remove 153-163, sync results 182-216 | `id` is **random and local** (45-48), not the server id. Has a colour, but no UI changes it. Limit of 12 (16); mobile has none. Removal is local only. |
| Subjects | normalised title to `{ rawTitle, customTitle?, customColor?, emoji?, note? }` | `store/subjectReducers.ts`: save 157-169, reset 171-180, reset all 182-192, snapshot 194-201 | no `updatedAt`. Resetting a subject also clears its exam rule. |
| Exam marks | the same four lists | same file 47-155; whole-snapshot undo 152-155 | `setEventExamStatus` (124-150) stores nothing when automatic detection already gives the wanted answer, so what is stored depends on **this client's detector** |
| Preferences | view, sidebar | `setPreferences` 218 | device |
| Event cache | events by token | `applySyncResults` | cache, in the same blob as user data |

Sync: on open, on window focus and every 15 minutes. The browser talks only to TanStack Start server functions, which call the API with tokens in POST bodies (`data/calendarServerFns.ts`). An account session on web therefore fits naturally server-side, with cookies.

Other tabs: a `storage` event makes a tab reload the whole blob (`store/calendarStore.ts:165-175`). Last tab to write wins for everything.

**Absent on web**: hidden events, personal events, checklists. Also tasks hub, activity, Home, calendar recolour UI, calendar order, language, time zone and weekend settings.

---

## 4. Event identity and how stable it is

### 4.1 Where the UID comes from (OBSERVED)

1. The parser reads the feed UID, unescapes it, and merges duplicate UIDs inside one feed (`server/src/modules/fetch/parsers/parse-ical.ts:425-475`).
2. If the feed gives no UID, the server makes one (`server/src/modules/fetch/pipes/generate-uid-pipe.ts:6-23`): a slug of the first 10 letters of the title, then a UUID v5 of `title + "-" + start`, then `@timecalendar.app`.
3. This runs **before** the school's own pipes (`server/src/modules/fetch/strategies/school-strategy.ts:31`), so it hashes the raw title.
4. Mobile trims the UID and drops blank ones (`mobile/src/features/calendar/data/sync/repository.ts:90-95`). Web trims it and cuts it at 300 characters, ending with "…" (`web/src/modules/calendar/data/mappers/calendars.ts:88`, 50).

### 4.2 Stability by type of feed

| Feed | On refresh | When a class moves | When a class is renamed | Two devices |
| --- | --- | --- | --- | --- |
| Has real UIDs | stable | same UID (depends on the provider) | same UID (depends on the provider) | same |
| No UID (generated) | stable | **new UID** | **new UID** | same, because the hash is deterministic |
| Random UIDs per fetch | **all new** | all new | all new | **different** |
| Hyperplanning style | stable | likely stable | likely **new if the teacher changes** (INFERRED: the sample `Cours-808574-4-Prevost_Emeline-Index-Education` contains the teacher name) | same |
| Repeating event (RRULE) | one entry only | n/a | n/a | same |

- **Random UIDs are a known case, not a theory.** `server/src/modules/calendar-log/models/change-detection/detect-bad-ical-implementation.ts:5-15` says some providers "do not provide the same event identifier with each request". The change log then falls back to comparing title, place, start and end. That repair is **only for the change log**: the UIDs sent to clients still change at every fetch. A session hidden in the evening is back in the morning.
- **Collision.** Two events without UID, with the same title and the same start (two parallel groups), get the same generated UID. Each client keeps one.
- **Repeating events** become one entry (`server/src/modules/fetch/parsers/__tests__/parse-ical.test.ts:112`), so there is no "UID plus occurrence date" problem. If expansion is added one day, all UID-keyed state needs an occurrence part. Reserve it in the key format now.

### 4.3 Titles

Subject rules, "hide all sessions" and subject exam marks use the title. Titles survive UID problems but not a rename by the school (for example a new semester code). Nothing can fix that automatically; the subjects screen should keep listing rules with no matching event, as web already does (`web/src/modules/calendar/business/workspaceEvents.ts:66-121`).

Title keys differ between clients in one rare case: web cuts titles at 300 characters.

### 4.4 Recommended fix: match by UID, then by fingerprint

Store with each UID-keyed record: `uid`, normalised title, start, end. At read time:

1. use the event with this UID if it exists;
2. otherwise use the single event with the same normalised title and start;
3. otherwise show the item as "no longer in your calendar", with its stored title and date.

Do this **at read time, without rewriting the record**. If devices rewrote keys on their own, two devices with different refresh times would push competing changes. Step 2 fully covers random-UID feeds. Step 3 gives orphaned checklists somewhere to appear.

Better placement: the server sends the fingerprint as one more field on each event, so three clients never compute it differently.

### 4.5 The same rule written several times

| Rule | Copies | State |
| --- | --- | --- |
| Subject normaliser | `mobile/src/features/subject-customization/data/normalize.ts:19-27`, `mobile/src/features/calendar/data/exam-overrides.ts:10-18`, `web/src/modules/calendar/business/subjectOverrides.ts` | same today, by hand |
| Exam detector | `mobile/src/features/calendar/data/exam-detection.ts`, `web/src/modules/calendar/business/examDetection.ts` | **drifted** |
| UID cleaning | mobile trims, web trims and cuts | different |
| Hidden title match | mobile, exact | differs from the subject key |

The web detector's header says it "mirrors mobile's `exam-detection.ts` verbatim". It did until 11 December: `6f789603` extended mobile only. Web does not know `jury`, `khôlle`, `devoir surveillé`, `devoir commun`, `concours blanc`, nor several qualifiers (`oral` and `pratique` for contrôle; `terminale`, `continue` and `pratique` for évaluation; `terminale`, `pratique`, `commune` and `blanche` for épreuve). The same "Devoir surveillé de maths" is an exam on the phone and an ordinary class on the web.

This matters for sync because web stores **no** mark when its detector already agrees. A choice made on one client would then mean something else on another. The fix is one shared detector, and always storing the student's explicit choice.

---

## 5. Two devices importing the same feed

OBSERVED: `POST /calendars` always creates a new row with a new random token (`server/src/modules/calendar-sync/services/calendar-sync.service.ts:66-92`). There is no lookup by URL.

| | Device A | Device B | Merges? |
| --- | --- | --- | --- |
| Server calendar id, token | A1 | B1 | **no** |
| Event UIDs | u1, u2 | u1, u2 | yes, except random-UID feeds |
| Titles | same | same | yes, except if a school pipe renames titles and the two imports picked different schools (INFERRED: `server/src/modules/fetch/services/fetch.service.ts:17-21` picks the strategy by school or URL; ESIEE and Angers change titles) |
| Subject rules, hides, exam marks, checklists | keyed by UID or title | same | **yes, by themselves** |
| Name, visibility, colour, activity, push subscription | per calendar | per calendar | only after dedupe |

After sign-in, without dedupe, the student sees two calendars. On mobile their events collapse to one copy, because `uid` is the primary key; on web they appear twice, because the key includes the calendar (`web/src/modules/calendar/business/workspaceEvents.ts:127-154`).

**A trap in the collapse.** Mobile keeps the first copy in server order (`dedupeByUid`, `mobile/src/features/calendar/data/sync/repository.ts:84-98`), and the server returns the newest calendar first (`server/src/modules/calendar/repositories/calendar.repository.ts:304`). If the newest calendar is hidden, the shared events disappear from the visible older one too. This already happens today with two student groups sharing a lecture. Duplicates created by sign-in would make it common.

**Recommended flow at sign-in:**

1. The client sends the tokens it holds.
2. The server resolves each token to its row and URL, and groups by (normalised URL, school) within the account.
3. For each group it keeps one canonical calendar and answers with a map from local id to canonical id.
4. The client, in one transaction: inserts the canonical row, copies the local visibility and colour if the account has none, removes the duplicate row **without the server delete**.
5. A normal calendar sync follows. Activity and push subscription adjust on their own.

Leave the unused server row alone: another person may hold its token from a QR code. The retention job collects it later.

---

## 6. Capturing local changes

### 6.1 Options compared

| Option | Verdict | Why |
| --- | --- | --- |
| **Outbox row written by the repository function, same transaction** | **Recommended** | Four SQLite repositories, one place each. Knows the intent (undo, cascade, coalescing). The change and its outbox row are saved together or not at all. Testable. |
| SQLite triggers | Good second choice, or a safety net in tests | Cannot be forgotten, sees old and new values, still works from raw SQL. But it also fires for environment reset, legacy import, demo seed and remote changes, so each needs a bypass flag. "UPDATE OF column" fires when a column is listed in SET even if its value did not change, and our upserts set every column, so each trigger must compare old and new. Source: https://www.sqlite.org/lang_createtrigger.html |
| expo-sqlite change listener | **Not for capture.** Already used to refresh the UI. | Reports database, table and row id only: no operation, no values, and a deleted row can no longer be read. Runs after the write, in memory, so an app kill loses it. Source: https://docs.expo.dev/versions/latest/sdk/sqlite/ |
| SQLite session extension | **Not suitable** | It exists in expo-sqlite and is compiled in our version. But a changeset is a binary blob made for another SQLite with the same schema, our server is Postgres, `applyChangesetAsync` takes no conflict handler, and changes are recorded only after attaching. MMKV data is out of reach. Sources: https://www.sqlite.org/sessionintro.html, https://www.sqlite.org/session/sqlite3session_attach.html, Expo page above |
| MMKV value listener | **Not for capture** | Gives the key only, not the old value, and there is no transaction with SQLite. Source: https://github.com/margelo/react-native-mmkv/blob/main/docs/LISTENERS.md |
| TanStack Query cache | **Not applicable** | Holds no user state on mobile |
| Zustand subscription (web) | Weak | Sees the whole new state, must diff it, cannot tell a user change from a rehydrate caused by another tab. Put the outbox write in the store's action functions, or better, in IndexedDB transactions. |

All sources checked on 2026-12-23. INFERRED, not stated on those pages: a session's recorded changes live in memory and are lost if the app dies before the changeset is read.

### 6.2 Who writes user data to SQLite today

| Writer | Capture? |
| --- | --- |
| `mobile/src/features/calendar-sources/data/user-calendars/repository.ts` | yes, except name convergence from the server |
| `mobile/src/features/subject-customization/data/repository.ts` | yes |
| `mobile/src/features/personal-events/data/repository.ts` | yes, except re-keying old padded UIDs |
| `mobile/src/features/event-checklists/data/repository.ts` (also used by the tasks hub) | yes |
| `mobile/src/db/reset.ts:34-51` | **never** |
| `mobile/src/db/legacy-migration.ts` (Flutter import, raw SQL) | no; the first sign-in upload covers it |
| `mobile/src/features/developer/data/screenshot-seed.ts` | **never** |
| the future "apply remote change" code | **never**, or changes echo forever |

### 6.3 Refactors needed first, in order

Each step is useful alone and can ship before any account exists.

1. **Shared rules package** (normaliser, exam detector, UID cleaning), with the mobile test suites as its tests. Size M.
2. **Hidden events and exam marks to SQLite**, one row per key ([section 8](#8-mmkv-to-sqlite-migrations-reset-and-backup)). Normalise hidden titles at the same time. Size M.
3. **Undo by key.** Replace the two whole-snapshot restores with "set these keys back to these values". Size S.
4. **Checklist order keys**, no more renumbering; delete in one transaction; fixes the duplicate order bug. Size M.
5. **Tombstones and per-field stamps** on calendars, subjects, personal events, checklist items, hidden events, exam marks. Every read must filter deleted rows. Size M.
6. **Detach a calendar instead of deleting it on the server**, and a proper state for a calendar that no longer exists. Size S to M.
7. **Text writes grouped**: keep the local write per keystroke, which protects against data loss, but create the outbox entry on blur or after a pause. Size S.
8. **Fingerprints and orphan recovery** ([section 4.4](#44-recommended-fix-match-by-uid-then-by-fingerprint)). Size M.

A possible shape for step 2 (a sketch, not a decision):

```sql
CREATE TABLE event_rules (
  kind       TEXT NOT NULL,  -- 'hidden' | 'exam'
  scope      TEXT NOT NULL,  -- 'session' | 'subject'
  key        TEXT NOT NULL,  -- trimmed UID, or normalised title
  value      TEXT NOT NULL,  -- hidden: 'yes' | 'no'; exam: 'yes' | 'no' | 'auto'
  title      TEXT,           -- raw title, for display and matching
  starts_at  TEXT,           -- session only
  ends_at    TEXT,           -- session only
  updated_at TEXT NOT NULL,
  PRIMARY KEY (kind, scope, key)
);
```

A value of `no` or `auto` is its own tombstone, so these two types need no `deleted_at`.

---

## 7. What happens when a remote change is applied

Assumption: a sync runtime writes the merged values to SQLite on the same connection. It would mount as one more headless component beside `StartupSync` in `mobile/src/app/_layout.tsx:190-398`, after migrations and the legacy import.

| Surface | Reaction | Work needed |
| --- | --- | --- |
| Calendar view | The window subscribes to table changes (`mobile/src/features/calendar/data/use-calendar-window.ts:29`) and re-reads its chunks; hidden events and subject rules are applied on top (`mobile/src/features/calendar/data/calendar-window-store.ts:391-430`). | none for SQLite data; hidden events and exam marks need the move to SQLite or a write through the storage seam |
| Home, tasks hub, search, lists | Live queries re-run (`mobile/src/db/live-query.ts`). Many rows in one transaction give one refresh, because notifications are grouped (`mobile/src/db/table-changes.ts:9-28`). | apply each pull in one transaction |
| Subject colours and titles | Re-applied when the signature changes | the merge must change `updated_at` |
| **Checklist line being typed** | `useDraftContent` replaces the draft when it receives a value this row did not write (`mobile/src/features/event-checklists/ui/event-checklist.tsx:405-440`). **The student's text jumps while typing.** | hold remote text for a focused row, or merge after blur |
| Personal event form open | The form keeps its own values; saving overwrites the whole record | acceptable; last save wins |
| Event details open on a deleted event | Follows the existing "event not found" path | check the copy |
| Calendar visibility switch | A local toggle keeps an overlay until the database agrees (`mobile/src/features/calendar-sources/ui/visibility-controller.ts:38-61`). If a remote opposite value arrives at that moment, the switch can show the local value until the screen is reopened (INFERRED). | clear the overlay when the write succeeds |
| **Widgets** | New snapshot 750 ms after a change, **only while the app's JavaScript runs** | accept: widgets catch up at next open. No background sync in the first version. |
| **Class reminders** | Re-planned when events change, **only while the app runs**. An event hidden on the laptop still rings on the phone until the app is opened. | accept and say so in the help text, or add a background task later |
| Push notifications | Subscription follows the list of calendars | none |
| Activity | Reconciles added and removed calendars | none |
| TanStack Query cache | Holds only schools, guides, flags and calendar requests. No user state. | nothing to invalidate |
| New calendar from the account | The row appears, but its events need a calendar sync | after a pull that adds a calendar, call the existing sync |
| Web | One store, every view derives from it. A write re-renders all. | same care for a line being typed |

Triggers to reuse: foreground return with a 5-minute window (`mobile/src/features/activity/data/lifecycle.ts:50-78`) and network regained (`mobile/src/api/query-managers.ts:81-88`).

---

## 8. MMKV to SQLite, migrations, reset and backup

### 8.1 What to move

| Key | Move? | Why |
| --- | --- | --- |
| `hiddenEvents.set` | **yes** | user data, needs per-key dates, and a transaction with the outbox |
| `examOverrides.set` | **yes** | same |
| `userCalendars.pendingServerDeletes` | yes, into the outbox | already a small queue; its write-ahead trick becomes a plain transaction |
| theme, language, timezone, show weekends | no | read synchronously before the first paint. If they are ever synced, keep MMKV as the store and add only a date per key. |
| everything else | no | device state or cache |

### 8.2 How migrations work today

- Drizzle SQL migrations, 8 so far (`mobile/src/db/migrations/0000` to `0007`), run at the root gate before any screen (`mobile/src/db/migrate.ts`).
- They are SQL only and cannot read MMKV. The backfill needs a code step.
- Order at launch: database migrations, environment gate, Flutter import, then the app.

**The backfill must run after the Flutter import**, which writes hidden events into MMKV (`mobile/src/features/legacy-migration/data/preferences.ts:77-81`) and tracks that key with an edit fingerprint so it does not overwrite newer choices (`mobile/src/storage/migration-integrity.ts:4-12`). Two safe ways:

- **(a) preferred**: change the importer's destination to the new table in the same release, and adapt its "was this edited since" check;
- (b) keep the importer as is and make the backfill a repeatable merge, run after it on each launch until the import is finished.

Backfill rules: run in one transaction with a "done" marker row; merge, never replace; leave the MMKV key in place for at least one release, because an over-the-air update can be rolled back to JavaScript that still reads it (INFERRED). Existing entries have no date: give them the oldest possible date so that any real later change wins.

### 8.3 Environment reset

Developers can switch backend; production builds never do (`mobile/src/features/environment/data/orchestrator.ts:88-94`). The switch writes a journal, pauses queries, resets sessions, empties 7 tables, clears MMKV, resets notifications and widgets, then reloads (47-63).

What sync must respect:

- **A reset must not look like "the student deleted everything".** This is the strongest argument against triggers without a bypass.
- Sign out first: credentials, cursor, outbox and device id are backend-bound. `resetSessions` is the existing hook for this.
- New tables must be added to `resetBackendDatabaseWith` (`mobile/src/db/reset.ts:34-51`) by hand. A forgotten table leaks data from one backend into another account.
- `clearBackendBoundStorage` deletes **any key not in the classification table** (`mobile/src/storage/index.ts:169-184`). A safe default, but a library that writes its own MMKV key in this instance would lose it.

The same path is the natural base for the owner's sign-out choice "remove the data from this phone": empty the tables, clear the keys, **no server call**.

### 8.4 OS backup and restore

`mobile/app.config.ts:205-216,245-252` and `mobile/plugins/with-android-backup.js:24-38` include the SQLite and MMKV folders. So after a restore on a new phone:

| Item | If stored in SQLite or MMKV | Do instead |
| --- | --- | --- |
| Refresh token | copied; two phones share one session | Keychain / Keystore, this device only |
| Device id | copied; the server sees one device | regenerate when the install id differs. The app does this already for the notification permission (`notifications.permissionRequestedInstallId`). |
| Sync cursor | copied, old | harmless if pulling again is idempotent |
| Outbox | copied, may be sent twice | each change needs an id, and the server must accept duplicates |

`expo-secure-store` and `expo-auth-session` are not in `mobile/package.json`; `expo-web-browser` is.

---

## 9. Web parity, screen by screen

Components under `web/src/modules/calendar/components/` unless a full path is given. "New code" is non-test lines, estimated from similar existing screens (INFERRED).

### 9.1 What exists to build on

| Reusable piece | Size today | Reuse for |
| --- | --- | --- |
| `SubjectsManagerSheet` | 220 | hidden events manager, personal events list |
| `SubjectEditorSheet` | 582 | personal event form (colours, validation, dirty check) |
| `SessionScopeDialogUI.tsx` | 99 | hide this session or all sessions |
| `UpcomingExamsPanel` | 427 | tasks hub exams, undo, dismissed drawer |
| `CourseSearchDialog` | 602 | class picker in quick add |
| `EventDetailSheet/EventOptionsMenu.tsx` | 133 | hide, edit, delete entries |
| `design/`: AppButton, EmptyState, ResponsiveSheet, StatusBadge, SurfaceCard, Toaster | | all screens |

Not in the design package: a date-time field, a checklist row, a sectioned list. No date picker or drag-and-drop library is installed. Native date and time inputs inside MUI text fields are enough for personal events.

### 9.2 Groundwork, needed by all three features

| # | Work | Files touched | New code | Size |
| --- | --- | --- | --- | --- |
| G1 | User-data store in IndexedDB: records, import of the old blob, cross-tab updates, in-memory fallback | `store/` (new repository layer; `calendarStore.ts` keeps preferences and caches) | 700 to 1,000 | L |
| G2 | Shared rules package used by web | `business/examDetection.ts`, `business/subjectOverrides.ts` replaced | 50 to 100 (the rest is moved) | S |
| G3 | Event model: `WorkspaceEvent` requires `calendarId`, `calendarName`, `calendarColor` (`types/index.ts:86-101`). Add `source: "synced" or "personal"`. Merge personal events, filter hidden ones, never auto-detect exams on personal events. | `types/index.ts`, `business/workspaceEvents.ts`, `business/useWorkspaceEvents.ts` | 200 to 300 | M |
| G4 | Replace the `hasCalendars` gate. Today no school calendar means no sidebar, grid, shortcuts, search or print (`CalendarWorkspace/CalendarWorkspace.tsx:48-133`). Someone with only personal events would see the welcome screen. | `CalendarWorkspace.tsx`, `CalendarToolbar.tsx`, `ToolbarMoreMenu.tsx` | 50 to 100 | S |
| G5 | Store the server calendar id. It already arrives in each sync answer and is dropped. | `store/workspaceReducers.ts:182-216`, `types/` | 30 to 60 | S |

Search, exams panel, next course card, mini month and print all read the same `events` list. After G3 they follow on their own, except for small display details.

### 9.3 Hidden events

| Screen | What to build | New code | Size |
| --- | --- | --- | --- |
| Event details, options menu | "Hide" after the exam action, scope dialog when the course has several sessions, toast with Undo. Mobile order is: share, customise, exam, hide. | 120 to 180 | S to M |
| Every view | The hidden filter, applied **before** subject rules on the raw title, as mobile does | in G3 | |
| Search results | Mobile lets the student find and un-hide from details; on web decide whether search shows hidden events. Default: no. | 0 to 40 | S |
| Hidden events manager (new sheet) | Section by course, section by session with date, search, un-hide, un-hide all with confirmation, Undo, empty state. Add the "no longer in your calendar" entries that mobile hides today. | 300 to 400 | M |
| Entry points | Sidebar button with count, more menu | 40 | S |

Strings: mobile has 18 per language. Tests: filter unit tests, one page test (hide, disappears, undo), stories for the sheet.

### 9.4 Personal events

| Screen | What to build | New code | Size |
| --- | --- | --- | --- |
| Create and edit form (new sheet) | Title, place, start, end, 8 colours, notes, delete. Rules to copy from mobile: next half hour, 60 minutes, moving the start keeps the duration, end after start, warn before losing changes. | 450 to 650 | L |
| Event details | Variant without calendar and teachers, with Edit and Delete; confirmation that mentions the checklist | 100 to 150 | S |
| Week, 5-day and day grid | Personal style on `CalendarEventTileUI.tsx` | 20 to 40 | S |
| Agenda, mobile day view, print, search | Same data; replace the calendar name with "Personal" | 60 to 110 | S |
| Click or drag an empty slot to create | Load FullCalendar's interaction plugin, which its docs require for `dateClick` and selection (https://fullcalendar.io/docs/dateClick, https://fullcalendar.io/docs/plugin-index, checked 2026-12-23); not loaded today. Mobile day view needs its own button. | 80 to 120 | S |
| Personal events list (new sheet) | Upcoming and past, search, edit, delete | 250 to 350 | M |
| Entry points | "New event" in the toolbar, a shortcut, sidebar, and the welcome screen for people without a school feed | 60 | S |

Strings: 51 per language. Drag to move or resize is not in mobile: leave it out.

### 9.5 Checklists

| Screen | What to build | New code | Size |
| --- | --- | --- | --- |
| Event details section | Add, edit in place, check, delete, reorder with buttons and keyboard, progress "2/5". Works for school and personal events. Drag needs a library or custom code: start with move up and down. | 450 to 600 | L |
| Progress badge | On grid tiles, all-day row, agenda cards, mobile day view (slot beside `tc-tile-badge`, `CalendarEventTileUI.tsx:80-94,127-130`) | 80 to 120 | S |
| Tasks hub (new screen or large sheet) | Overdue, today, this week, later; exams of the next 30 days; filter; completed; dismissed exams; Undo; check from the list. The mobile version has 2,689 lines. | 800 to 1,100 | L |
| Quick add | Text plus choice of class, grouped by day | 200 to 280 | M |
| Orphaned items | "Tasks from classes no longer in your calendar", on both clients | 150 to 200 | M |

Strings: 13 for checklists, 70 for the hub.

### 9.6 Total

| Block | New non-test code |
| --- | --- |
| Groundwork | 1,030 to 1,560 |
| Hidden events | 460 to 660 |
| Personal events | 1,020 to 1,480 |
| Checklists and tasks hub | 1,680 to 2,300 |
| **Total** | **about 4,200 to 6,000**, plus 200 to 300 for wiring, routes and strings |

For comparison, the web calendar module has 10,689 non-test lines and 3,543 test lines. At the same ratio, add 1,400 to 2,000 lines of tests. Strings: about 152 more per language, on top of 269; a parity test between French and English already exists.

**Order I suggest**: G1 to G5, hidden events (smallest, proves the store), personal events, checklist section and badge, tasks hub last. Checklists in event details are useful without the hub.

### 9.7 Other gaps, outside the three confirmed features

| Gap | Suggestion |
| --- | --- |
| Calendar colour and order UI | Include. Colour already exists in web data with no way to change it; mobile needs a new column. S on web, M on mobile. |
| Import a calendar by token or QR | Skip. An account replaces the need. |
| Limit of 12 calendars on web, none on mobile | Raise it or drop it. An account with 13 calendars must not fail on web. |
| Activity feed on web | Later, own project |
| Home / today screen on web | Skip. The next course card covers most of it. |
| Language, time zone and weekend settings | Later |
| Share an event as text | S, cheap |
| Notifications, reminders, widgets | Not applicable on web |

---

## 10. Is localStorage still adequate?

**For what web stores today, yes. For user data under sync, no.**

| Problem | Evidence |
| --- | --- |
| Old tabs erase new fields | Unknown fields are dropped on read and the whole blob is rewritten on any change (`web/src/modules/calendar/store/workspacePersistence.ts:199-210`, 251-266). If a new version adds `personalEvents` to this blob, a tab open since yesterday deletes them. |
| Two tabs overwrite each other | Whole blob, last write wins |
| User data shares a small quota with a cache | Browsers allow about 5 MiB of localStorage per origin. The cache accepts up to 5,000 events per calendar and 12 calendars. |
| Failure is silent | Over quota, the event cache is dropped; if that fails too, changes live in memory until the tab closes, with no message (256-265) |
| No partial write | Adding one checklist item rewrites the entire cache, synchronously |

**Zustand's version option does not help with old tabs.** Its documentation says that when the stored version differs and there is no `migrate` function, the stored state is ignored and overwritten at the next change (https://zustand.docs.pmnd.rs/reference/middlewares/persist.html, checked 2026-12-23). So never extend this blob: use a new store.

**IndexedDB fixes all five**, with real transactions, so a change and its outbox entry are saved together. With Dexie, changes are announced to other tabs, and by default an old tab's connection is closed when a newer tab upgrades the schema (https://dexie.org/docs/Dexie/Dexie.on.storagemutated, https://dexie.org/docs/Dexie/Dexie.on.versionchange, checked 2026-12-23).

**What IndexedDB does not fix: Safari.** WebKit deletes all script-written storage, IndexedDB included, after 7 days of browser use without a click, tap or key press on the site; web apps added to the home screen are exempt (https://webkit.org/tracking-prevention/). Browsers also evict all of an origin's data at once, not a part of it (https://developer.mozilla.org/en-US/docs/Web/API/Storage_API/Storage_quotas_and_eviction_criteria). Both checked 2026-12-23. The app already asks for persistent storage (`workspacePersistence.ts:228-237`); Safari grants it by heuristics such as being a home screen app (https://webkit.org/blog/14403/updates-to-storage-policy/).

This matters more once web holds notes and tasks that exist nowhere else. The owner wants no push to sign in, so the honest option is one factual line in settings ("Saved in this browser only"), which the sidebar and the welcome screen already show (`storage.browserOnly`), and no banner.

**Migration**: read `tc_web_workspace_v1` once, write records to IndexedDB, mark it done, keep the old key read-only for a few weeks. Keep the event cache separate from user data.

---

## 11. Bugs and hazards

### 11.1 Bugs and data loss that exist today, without sync

| # | Problem | Where | Severity |
| --- | --- | --- | --- |
| B1 | Removing a calendar on a phone hard-deletes it for every phone and browser holding the same token. The token is the only authorisation. | `mobile/src/features/calendar-sources/data/user-calendars/actions.ts:34-53`, `server/src/modules/calendar/repositories/calendar.repository.ts:342-353` | high once shared or synced |
| B2 | A calendar deleted on the server is handled badly. **Mobile, several calendars**: its events vanish silently, the calendar stays in the list. **Mobile, only calendar**: the empty answer is read as a network fault, so every sync fails forever while old events stay. **Web**: old events stay forever, no message. | `mobile/src/features/calendar/data/sync/sync.ts:92-95`, 97-113; `web/src/modules/calendar/store/workspaceReducers.ts:182-216`; the server leaves unknown tokens out of its answer | high |
| B3 | Calendars unused for 365 days are hard-deleted every night at 03:00 UTC (merged 11 December, `acaaaf08`). A student back after a gap year lands in B2. | `server/src/modules/data-retention/repositories/data-retention.repository.ts:14-42`, `server/src/config/constants.ts:61-67` | medium |
| B4 | With random-UID feeds, session hides, session exam marks and checklists are lost at each refresh. | [section 4.2](#42-stability-by-type-of-feed) | high for those schools |
| B5 | Checklists whose event is gone are unreachable, with no recovery. | `mobile/src/features/tasks-hub/data/selectors.ts:69-78` | high (notes look lost) |
| B6 | An event shared by a hidden calendar and a visible one can vanish from both. | `mobile/src/features/calendar/data/sync/repository.ts:84-98`, `server/src/modules/calendar/repositories/calendar.repository.ts:304` | medium |
| B7 | Two checklist items can get the same order after a delete in the hub, then an add. | `mobile/src/features/tasks-hub/data/hooks.ts:268-289` | low |
| B8 | Checklist delete and renumbering are two transactions. | `mobile/src/features/event-checklists/data/hooks.ts:140-149` | low |
| B9 | Hidden titles need an exact match, subject rules a normalised one. | `mobile/src/features/calendar/data/hidden-filter.ts:16-25` | low |
| B10 | Hidden UIDs that left the feed stay stored forever and are not listed. | `mobile/src/features/hidden-events/ui/hidden-events-screen.tsx:30-37,90-100` | low |
| B11 | Web and mobile disagree on what is an exam. | [section 4.5](#45-the-same-rule-written-several-times) | medium |
| B12 | Repeating events in a feed appear once. | `server/src/modules/fetch/parsers/__tests__/parse-ical.test.ts:112` | medium, for feeds that use RRULE |
| B13 | Parallel sessions without UID, same title and start, collapse to one. | `server/src/modules/fetch/pipes/generate-uid-pipe.ts:6-23` | low |
| B14 | Web drops events without a title; mobile shows "no title". | `web/src/modules/calendar/data/mappers/calendars.ts:92` | low |
| B15 | Web loses all changes silently when storage is full or blocked. | `web/src/modules/calendar/store/workspacePersistence.ts:256-265` | medium |
| B16 | Activity's last-read date can move backwards. | `mobile/src/features/activity/data/repository.ts:343-351` | low |
| B17 | No calendar refresh when a phone returns to the app after a successful launch sync. | `mobile/src/features/calendar/data/sync/startup.ts:7-13,29-36` | low |

B2, B4, B5, B7 and B11 are worth fixing whatever is decided about sync.

### 11.2 Hazards that appear with sync

| # | Hazard | Guard |
| --- | --- | --- |
| S1 | Sign-out with "remove data" or duplicate cleanup goes through the normal remove function and deletes server calendars | a separate local-only detach function |
| S2 | Environment reset, Flutter import or demo seed captured as user changes | capture in repositories; explicit bypass; a test that a reset leaves the outbox empty |
| S3 | A remote change applied through a capturing function is sent back, forever | separate apply path |
| S4 | Renumbering marks untouched items as edited | order keys |
| S5 | Undo restores a whole snapshot over remote changes | undo by key |
| S6 | Text jumps while typing a checklist line | hold remote text for the focused row |
| S7 | One outbox entry per keystroke | coalesce per item and field |
| S8 | Empty new checklist rows appear on other devices | push only once there is text |
| S9 | Restored phone shares device id and session with the old one | [section 8.4](#84-os-backup-and-restore) |
| S10 | Re-upserting a calendar from the account sets it visible | write only the changed fields |
| S11 | Subject merge without a new `updated_at` does not repaint | always bump it |
| S12 | An old web tab erases new fields | new IndexedDB store |
| S13 | Web cuts UIDs and titles longer than 300 characters; keys then differ from mobile | one shared cleaning rule; reject or keep, never cut |
| S14 | Exam choice not stored when automatic detection agrees | always store the explicit choice |
| S15 | Restored calendars but onboarding still shown | set the handled flag |
| S16 | Account with more than 12 calendars on web | drop the limit |
| S17 | Phone clocks are wrong; every stamp above is the device clock | let the server order changes, or correct with a server time offset |
| S18 | An app update lands while old app versions still write `hiddenEvents.set` | old versions do not sync; the backfill merges at upgrade |

### 11.3 Strategy doc claims, checked

| Claim | Result |
| --- | --- |
| Web store is `tc_web_workspace_v1`, 12 calendars at most | correct |
| Web subject rules have no `updatedAt` | correct |
| Web has no hidden events, personal events, checklists | correct |
| `POST /calendars` creates a new token each time, no dedupe by URL | correct |
| Personal events have no modification date | **misleading**: `exportedAt` is set to now at each save (`mobile/src/features/personal-events/form/build.ts:29`), so existing rows already have a usable date |
| Personal event `uid` is a UUID | **not always**: imported Flutter rows keep any string up to 512 characters |
| Same `uid`, different content at first pairing: keep both copies | I disagree, see note 2 in section 1 |
| Inventory of MMKV keys | **incomplete**: misses the two tablet keys, the pending server deletes, the push token journal, the reinstall marker |
| Written before retention and calendar deletion were merged | B1 and B3 are not covered |

---

## 12. What I could not check

- **Real UID behaviour of ADE feeds**, the most common French system. There is no ADE UID sample in the repo, and production access is out of scope. This decides how urgent B4 is.
- **How many feeds** are random-UID, no-UID or RRULE.
- Whether production overrides the retention settings. I found no override in the platform repo (`DATA_RETENTION_CRON`, `RETENTION_INACTIVE*`), so I assume the defaults apply.
- Actual size of a web blob for a real student.
- Behaviour on a device. The visibility overlay (section 7) and rollback of over-the-air updates (section 8.2) are reasoned, not reproduced.
- Library types were read from expo-sqlite 58.0.18 in the main checkout; the reference worktree has no installed packages, so its lockfile may resolve a slightly different patch version.

---

## What would change my mind

- **Triggers instead of repositories (H3)**: if the chosen sync engine captures changes itself with triggers or views, use its mechanism, with a bypass for reset, import and seed.
- **Ready-made engine that owns the schema**: then section 6.3 changes shape, but steps 1, 2, 3, 6 and 8 stay necessary.
- **Per-record personal events (M3)**: if web adds drag to move, a move and a title edit on two devices become common. Then split into two groups: time (start and end together) and the rest.
- **Fingerprints (M1)**: if a server query shows random-UID feeds are under about 1% of calendars, keep only the orphan recovery screen.
- **Account-level names (M4)**: if a calendar is one row per account and never shared, the name can stay on the server calendar row, which is simpler.
- **IndexedDB on web (H9)**: if web becomes online-only for signed-in users and keeps local storage only for the signed-out case, the cache could stay as it is. Signed-out personal events and checklists would still need a safer store than the blob.
- **Not syncing preferences (L1)**: if phone plus tablet turns out to be the main use, theme and language become worth it.

## Open questions

| # | Question | My default |
| --- | --- | --- |
| 1 | When a signed-in student removes a calendar, does it leave all their devices? | Yes, it is their list. The server row is only detached, never deleted by the client. |
| 2 | And when signed out, should "remove" still delete the server calendar? | No. Let the retention job collect it. If immediate deletion is needed for privacy, make it an explicit second action. |
| 3 | What does a client show when a calendar no longer exists on the server? | Keep the last known events, mark the calendar "no longer available", offer to import it again or remove it. The server must report missing tokens explicitly. |
| 4 | Are account-linked calendars exempt from the 365-day purge? | Yes, while the account exists. Inactive accounts get their own rule. |
| 5 | Should hidden titles use the normalised key? | Yes, converted during the move to SQLite. |
| 6 | Do we fix orphaned checklists before sync? | Yes. Otherwise sync faithfully copies invisible notes. |
| 7 | One person deletes a personal event while another device edits it: who wins? | The latest change wins, whole record. If the edit is later, the event comes back. |
| 8 | Do calendar colours reach mobile? | Yes, as the calendar's dot in lists only. Event tiles keep feed and subject colours. |
| 9 | Does web keep a limit on calendars? | No fixed limit in the client; one high limit on the server for both. |
| 10 | Is the tasks hub part of "checklists" for web parity? | Yes, but as the last step, after checklists in event details. |
| 11 | Do reminders and widgets need background sync? | No for the first version. They catch up when the app opens. |
| 12 | Can the shared rules package be used by the server too? | Yes, so the fingerprint is computed once, on the server. |
