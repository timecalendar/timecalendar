# R06. Everything that can go wrong

Lens: sync edge cases for TimeCalendar, the invariants that prevent them, the merge rules, and a test plan that proves it.
Date: 2026-12-23. Code read at `02f4ed27` (origin/main). All external pages were checked on 2026-12-23.

## Summary

1. The largest risks are not merge conflicts. They are existing behaviours of the standalone app that become destructive once two devices share data.
2. Removing a calendar on one phone hard-deletes it on the server for every holder, and the feed URL is stored nowhere else. This must change before sync ships.
3. The calendar sync endpoint silently omits calendars it cannot find. The phone then erases their events, or shows an old timetable forever.
4. Two of the seven data types to sync (hidden events, exam choices) live in MMKV as whole blobs. They cannot share a transaction with a sync cursor, so they must move to SQLite first.
5. Nine invariants (section 1) remove or shrink most of the 92 cases below. The most important one: only a person's delete deletes; absence never does.
6. Merge rule in one line: per-field last write wins in server arrival order, deletes win over edits, first merge adds and never deletes, and the cloud wins a first-merge tie.
7. No new algorithm is needed. Each rule comes from a named product or protocol: Figma, WatermelonDB, Todoist, Replicache, CloudKit, Chrome Sync, Firefox, Standard Notes, JMAP, WebDAV sync.
8. Sign-out with "keep" is safe if the data keeps the name of its account. Signing in to another account must then ask before mixing. That same path also repairs "I signed in with the wrong provider".
9. With Keycloak's default 30-day offline idle limit, students who skip the app over the summer are signed out in September. The realm needs a longer limit.
10. Proof comes from a seeded multi-device simulator (fast-check, real SQLite, real server) with 13 properties and a list of planted bugs it must catch.

## Recommendations, ranked by confidence

| # | Recommendation | Confidence |
| --- | --- | --- |
| 1 | Make the server refuse to hard-delete a calendar that any account references, including when the request comes from an already installed app version (D1). | Very high |
| 2 | Never infer a delete from absence. Deletes are explicit tombstones, kept for the life of the account, and a full pull returns them too (I1). | Very high |
| 3 | Move hidden events and exam choices from MMKV blobs to per-key SQLite rows before sync (I4). | Very high |
| 4 | Replace calendar events per calendar, not for the whole table, and have the server report a status per token (D3). | Very high |
| 5 | Send field-level changes with a client-made UUID, and record that UUID in the same transaction as its effect (I2). | Very high |
| 6 | Key every server row by account and record id together, never by record id alone (I7, B5). | Very high |
| 7 | Let the server define order with a per-account counter incremented inside the write transaction. Ignore device clocks (I3). | High |
| 8 | Use one algorithm for first sign-in, return after a long absence, app upgrade and server restore (section 2.3). | High |
| 9 | Set the realm's offline session idle limit to about 400 days, and treat an expired session as "paused", not as an error or a sign-out (B6). | High |
| 10 | Deletes win over edits. Keep deleted content for 30 days on the server for support, then blank it (C3, E6). | High |
| 11 | When signed in on the web, make edits online-only. This removes the tab, eviction and web outbox cases (F4 to F6). | Medium |
| 12 | Drop the earlier strategy's merge undo, conflict copies and exam conflict prompt. The rules below make them unnecessary for this data (2.4). | Medium |

### Fix in the standalone app before sync

These are worth doing while the standalone app is the only product, because each one needs a migration or an installed-base change:

1. Replace events per calendar and return a status per token (D3).
2. Move hidden events and exam choices to SQLite rows (I4, E14).
3. Stop checklist reorder from stamping and renumbering every row (C4).
4. Save only the fields that changed in the personal event form (C17).

The hard-delete guard (D1) cannot be complete before accounts exist, because it needs a reference to check. It must ship with the first account table, before any client can sign in.

## How to read the evidence

- **OBSERVED**: I read it in the code or on the cited page. Code citations are relative to the repository root.
- **INFER**: my reasoning. All likelihood and damage ratings are INFER, because I have no usage data.
- **NOT CHECKED**: listed at the end of the evidence.

I ran no code. Some web pages (WatermelonDB, Replicache, Todoist, Figma, Dropbox, fast-check, RFC 6578, Firestore, Google Calendar, Expo, WebKit) were read through a summarising fetch tool that returns quotes. I read the raw text of the Apple, Keycloak, Firefox, Chromium, Standard Notes, AppAuth, body-parser and fractional-indexing sources, and the raw JMAP and IMAP passages.

---

## 1. Invariants

This is the smallest set I found that makes most cases impossible or harmless.

| Id | Invariant | Where it comes from |
| --- | --- | --- |
| I1 | **Only a person's delete deletes.** An empty answer, a failed read, a truncated list, a reset, a sign-out or a lost account never produces a delete. Deletes travel as tombstones, and a full pull includes them. | WebDAV sync reports each removed member explicitly with a 404 ([RFC 6578](https://www.rfc-editor.org/rfc/rfc6578.txt)). WatermelonDB sends deleted ids ([backend rules](https://watermelondb.dev/docs/Sync/Backend)). |
| I2 | **Every change is a small, repeatable command.** It names the fields that changed and carries a UUID made on the device. The server stores the UUID in the same transaction as the effect, so a retry does nothing. | Todoist skips a command whose UUID already succeeded ([Sync overview](https://developer.todoist.com/api/v1/sync/overview.md)). Replicache updates `lastMutationID` transactionally with the effects ([push](https://doc.replicache.dev/reference/server-push)). |
| I3 | **The server orders changes; device clocks never do.** Each account has one counter, incremented in the write transaction. Cursors are values of that counter. | Figma: no timestamp is needed "because the server can define the order of events" ([article](https://www.figma.com/blog/how-figmas-multiplayer-technology-works/)). Replicache [per-space version](https://doc.replicache.dev/strategies/per-space-version). |
| I4 | **Data, unsent changes and cursor live in one SQLite file and change in one transaction.** | Chrome Sync asks that, if everything cannot be saved atomically, metadata is saved after data so the merge runs again ([source](https://raw.githubusercontent.com/chromium/chromium/main/components/sync/model/data_type_sync_bridge.h)). |
| I5 | **A pull never overwrites a field that has an unsent local change.** | WatermelonDB takes the server version "except for any column that was changed locally since last sync" ([SyncImpl](https://watermelondb.dev/docs/Implementation/SyncImpl)). |
| I6 | **Local data carries the name of its owner:** account, environment, server epoch and install marker. If any of them does not match, nothing is sent. Moving data between accounts needs a person's choice. | CloudKit's sync engine resets its state, including unsent changes, when the account changes ([AccountChange](https://developer.apple.com/documentation/cloudkit/cksyncengine-5sie5/event/accountchange)). IMAP's UIDVALIDITY plays the epoch role ([RFC 3501](https://www.rfc-editor.org/rfc/rfc3501.txt)). |
| I7 | **The server owns feeds; an account only references them.** No client can hard-delete a referenced feed. Every server key is (account, record id). | Specific to this app. See D1 and B5. |
| I8 | **Derived things are rebuilt on each device and never synced:** event cache, activity rows, reminders, widgets, push registration. | Specific to this app. |
| I9 | **A client never drops or rewrites what it does not understand.** It sends only the fields it changed. An app update triggers a full pull. A refused command is set aside and does not block the queue. | Replicache marks an invalid mutation as processed so the client is not stuck. WatermelonDB's `migration` pull parameter exists for the upgrade case. |

### Sync state on the device

One SQLite row, in the same file as the data:

| Field | Purpose |
| --- | --- |
| `account_id` | The server's own id for the account, not the Keycloak subject or the email |
| `environment` | Production, preprod or dev |
| `epoch` | Random value the server changes after a database restore |
| `cursor` | Last account counter value applied to this database |
| `schema_version` | Sync schema the app had when the cursor was written |
| `install_marker` | Copy of a random value kept in device-only storage |
| `state` | `never`, `connected`, `paused`, `kept` |

An OS backup copies this row together with the data, so the cursor always describes the database it sits in. Only the install marker differs after a restore, and that is how the app detects a clone (A4).

---

## 2. Merge rules

### 2.1 Two kinds of record

**Items with their own id** (personal events, checklist items, calendar subscriptions). Created with a UUID. A delete is a permanent tombstone for that id. Adding the "same" thing again creates a new id.

**Choices with a natural key** (hidden events, exam choices, subject styles). The key is an event UID, a title or a subject key. There is no tombstone: clearing a choice writes an empty value. This lets a student hide, show and hide again without fighting an old delete.

### 2.2 Rule per data type

"Last write" always means the last one to reach the server.

| Data | Identity | Ongoing merge | First merge | Precedent |
| --- | --- | --- | --- | --- |
| Calendar subscription | UUID made when added. Matched among live subscriptions by server calendar id, then by normalised source URL. | Per field. Remove wins. | Union. Match by calendar id, then URL. No match: keep both. | Chrome Sync: if local and synced data match under different keys, delete one, "preferably local" |
| Calendar name | Field of the subscription, not of the shared feed row | Last write | Cloud value | Figma per-property |
| Calendar colour, visible | Fields of the subscription | Last write | Cloud value; local fills an empty one | Figma per-property |
| Personal event | `uid` | Per field. **Start and end are one field.** Delete wins. | Union by `uid`. Same `uid`: cloud value per field. | WatermelonDB per column. Figma stores two linked values as "a single property so they update atomically". |
| Personal event `exportedAt` | None | Not used for merging. Each device may set it locally. | Ignored | WatermelonDB: "you can never trust local timestamps" |
| Checklist text | Item `uuid` | Last write on the text | Union by `uuid`, cloud text | Figma: text is atomic, not merged |
| Checklist tick | Item `uuid` | Last write on the tick only | Cloud value | Figma per-property |
| Checklist position | Item `uuid` | Last write on a fractional key; ties sorted by `uuid` | Keep each side's order; local-only items go after cloud items | Figma fractional index, [fractional-indexing](https://github.com/rocicorp/fractional-indexing) |
| Checklist owner | `eventUid` | Never changes | Trimmed before sending | Existing app rule (`owner-uid.ts`) |
| Hidden event (one) | Event UID | Last write of hidden or shown | Union of hidden | Per-key register |
| Hidden event (by name) | Exact feed title | Last write of hidden or shown | Union of hidden | Per-key register |
| Exam, one class | Event UID | Last write of `exam`, `not_exam` or empty | Cloud value; local fills an empty one | Per-key register |
| Exam, whole subject | Subject key | Same | Same | Per-key register |
| Subject title, colour, emoji, note | Subject key | Last write per field | Cloud value per field; local fills empty ones | WatermelonDB per column |
| Activity read position | One per account | Highest server time wins | Highest | Max register. The app already stores a server time only (`mobile/src/db/schema.ts:288-292`). |
| Theme, language, time zone, views, zoom, weekends, startup tab | Device | Not synced | Not synced | See open question 3 |
| Reminders, push settings, OS permission | Device | Not synced | Not synced | I8 |
| Events, activity rows, unread count, school caches, recent searches | Derived | Never synced | Never synced | I8 |

Details that matter:

- **Start and end together.** If they merge separately, a phone that moves the start and a laptop that moves the end can produce an event that ends before it starts.
- **Exam choices need one value per key.** Today there are four lists (`mobile/src/features/calendar/data/exam-overrides.ts:29-34`). A plain union of lists from two devices can put one class in both "exam" and "not exam".
- **Position keys.** Compare them as plain strings, never with `localeCompare`; the library's README warns about this. Two devices can create the same key, and asking for a key between two equal keys throws (OBSERVED in the library source, `a + " >= " + b`). When neighbours are equal, give one a new key first.
- **Limits must be identical** on phone, web and server: title 80, note 500, calendar name 120. A client must not save a value back just because it displayed a shorter version (F9).

### 2.3 One algorithm for every full merge

Used for first sign-in, return with kept data, app upgrade with a new sync schema, and a server epoch change.

1. Wait until the legacy import has finished and no environment reset is running.
2. Pull all live records and all tombstones into a staging area. Change nothing visible.
3. Match local records with cloud records, using the identities above.
4. For each local record:
   - Live in the cloud: a field with an unsent local change keeps the local value. Every other field takes the cloud value. Local fills fields that are empty in the cloud.
   - Tombstoned in the cloud: delete it locally. The person deleted that exact item in this account.
   - Unknown to the cloud: queue a create.
5. In **one SQLite transaction**, write the merged data, the queue, the cursor and the account name.
6. Push the queue in batches. From here on it is an ordinary sync.
7. Rebuild reminders, widgets and push registration.

A crash before step 5 changes nothing. A crash after step 5 is a normal resume.

**Deliberate difference from the standards.** Google Calendar asks for "a full wipe of the client's store" when a token expires ([guide](https://developers.google.com/workspace/calendar/api/guides/sync)), and JMAP says the client must invalidate its cache. Those clients hold a cache. Our phone may hold the only copy of an unsent change, or of data the server lost in a restore. So a full pull merges and never wipes.

### 2.4 Where I disagree with the earlier strategy

`docs/local-cloud-sync-sharing-strategy.md` (sections 4.1 to 4.3) proposes duplicate copies for conflicting personal events, a prompt for exam conflicts, a coarse style choice and a full merge undo. I would drop all four:

- The conflicting values are one title, colour or tick. A student can fix them in one tap.
- A prompt during sign-in asks a question most students cannot answer.
- Merge undo needs its own protocol ("undone" state, second device behaviour) and its own edge cases.
- Its additive union and conservative feed matching are right, and I keep them.

---

## 3. Sign-out, both branches

The owner decided that sign-out asks whether to keep or remove the data on the phone.

### 3.1 At the moment of sign-out

| Situation | Keep on this phone | Remove from this phone |
| --- | --- | --- |
| Online, nothing unsent | State becomes `kept`. | Wipe. |
| Online, changes unsent | Try to send for a few seconds, then as above. | Try to send first. If it fails, use the row below. |
| Offline or session expired, changes unsent | Say "3 changes have not reached your account. They stay on this phone." | Ask a second time: "3 changes are not saved in your account. Remove them?" Default is cancel. |

Precedent: Chrome warns "Some data isn't saved in your account yet" and offers "Delete and sign out" ([strings](https://chromium.googlesource.com/chromium/src/+/refs/heads/main/chrome/app/generated_resources.grd)). Firefox offers a "Delete data from this device" checkbox ([strings](https://raw.githubusercontent.com/mozilla-firefox/firefox/main/browser/locales/en-US/browser/sync.ftl)).

**Remove** must work offline and when Keycloak is down. It clears the synced tables, the backend-bound MMKV keys, the tokens, reminders, widgets and the push registration (through the existing journal). It must **not** add anything to the pending calendar deletes journal, or signing out would erase the student's feeds (D1).

**Keep** leaves a normal standalone app. Feeds go on refreshing by token. The sync row stays, with state `kept` and the account id.

### 3.2 Afterwards, with kept data

| Next step | Behaviour |
| --- | --- |
| Uses the app without an account | Everything works. Edited fields are still marked as changed. Deletes are **not** recorded for the account. |
| Signs in to the **same** account | No question. Unsent changes from before sign-out are sent, then the full merge runs. Edits made while signed out win on the fields they touched. Items deleted while signed out come back. |
| Signs in to a **different** account | Ask: "This phone has data from another account. Add it to *b@example.com*, or remove it from this phone?" Options: Add, Remove, Cancel. Cancel is the default and leaves the app signed out. |
| Different account, chose Add | Unsent commands of the old account are discarded, because their effect is already in the local rows. The old cursor is discarded. The full merge runs against the new account. |
| Different account, chose Remove | A second confirmation if there are unsent changes, then wipe, then pull. |

**Why deletes made while signed out do not travel.** A plausible story: a student signs out, clears the phone, and signs in again to get everything back. If those deletes were sent, signing in would destroy the cloud copy. A returning item costs one tap. A destroyed account costs everything.

**Precedents for the different-account question.**
- Firefox: "A different user was previously signed in to sync on this computer. Signing in will merge this browser's bookmarks, passwords and other settings". Newer strings recommend a separate profile instead.
- Chrome: "This was me" (add my data) or "This wasn't me" (new profile).
- Standard Notes: a merge option that is on by default, plus a "Delete local data?" confirmation when it is off ([source](https://raw.githubusercontent.com/standardnotes/app/main/packages/web/src/javascripts/Components/AccountMenu/ConfirmNoMergeDialog.tsx)).

**When to ask at sign-in.**

| Local data | Ask? |
| --- | --- |
| None | No |
| Never connected, on a phone | No. The sign-in screen states what will be saved: "2 calendars, 14 tasks". |
| Never connected, on the web | Yes. The computer may be shared (A9). |
| Kept from the same account | No |
| Kept from another account | Yes |

---

## 4. Catalogue

Scales (INFER):
- Likelihood per student using sync, per year: **common** (most), **occasional** (some), **rare**, **very rare**.
- Damage: **severe** (data lost for good), **high** (wrong timetable or missing class), **medium** (visible annoyance, fixable), **low**.

### A. First sign-in and first merge

#### A1. Local data, empty cloud
Common. Damage high if wrong. **Handle in v1.**
- Trigger: the student's main phone signs in for the first time.
- Expects: nothing changes on the phone, and everything is now in the account.
- Handling: the full merge (2.3). Every local record becomes a create.

#### A2. Empty phone, full cloud
Common. Damage severe if the empty phone wins. **Prevent by design (I1).**
- Trigger: new phone, reinstall, or a first sign-in on the web.
- Expects: the whole timetable appears.
- Handling: an empty table produces no commands. Skip onboarding once the pull has at least one calendar.

#### A3. Both full and different
Common. Damage medium. **Handle in v1.**
- Trigger: a student has used the phone and the web separately, then signs in on both.
- Expects: the sum of both, with no lost work.
- Handling: union, and the cloud wins ties. Chrome Sync's merge does the same: local data absent from the account is uploaded, deletes "should not be needed", and the default conflict choice is the server's.

#### A4. Same data restored from an OS backup
Common. Damage high if the clone acts as the original. **Prevent by design (I2, I4, I6).**
- Trigger: a new phone is set up from iCloud or Android backup, and the old phone stays in use. Backups include the whole `SQLite/` and `mmkv/` folders (`mobile/plugins/with-android-backup.js:24-27`, `mobile/app.config.ts:205-216`).
- Expects: both phones work and nothing is doubled.
- Handling: records have the same UUIDs, so they match. The cursor sits in the same file as the data, so it is still true. Both phones may send the same queue, and the command UUIDs remove the duplicates. A different install marker gives the clone a new device entry.
- Do not use a per-device counter for commands, as Replicache does. Two clones would reuse the same numbers for different edits, and the server would ignore one of them.
- Android's own guide lists device-specific identifiers as files to exclude from backup ([guide](https://developer.android.com/identity/data/autobackup)). The app already pairs a flag with an install id for this reason (`mobile/src/features/notifications/data/types.ts:30-33`).

#### A5. Same feed imported twice
Common. Damage medium. **Handle in v1.**
- Trigger: the student imported the same school URL on the phone and the laptop before signing in.
- What happens today (OBSERVED): each import creates a new calendar row and token, with no URL check (`server/src/modules/calendar-sync/services/calendar-sync.service.ts:66-92`). Each row gets its own random subject colours (`server/src/modules/subject/services/subject.service.ts:29-31`). The web keys events by calendar, so it shows every class twice (`web/src/modules/calendar/business/workspaceEvents.ts:127-140`). The phone keeps one row per UID (`mobile/src/features/calendar/data/sync/repository.ts:84-98`), so hiding the newer copy hides the classes (INFER).
- Expects: one calendar, one set of colours.
- Handling: the server compares normalised URLs and maps the second subscription to the first. Normalise only what is safe: `webcal` to `https`, lower-case host, default port, no fragment. Never touch the query string, because school exports put the group there. On the device, change the calendar id of cached events in the same transaction so the timetable does not blink.
- Do not delete the extra feed row. Another unsigned phone may use it. Let retention remove it.

#### A6. Same school group through two different URLs
Occasional. Damage medium. **Accept and document.**
- Trigger: a new export link, another date range, or a different portal for the same group.
- Expects: ideally one calendar.
- Handling: keep both. The student removes one. Guessing equality from event content can merge two real groups.

#### A7. Two devices sign in at the same moment
Rare. Damage medium. **Handle in v1.**
- Trigger: phone and laptop signed in side by side.
- Expects: no duplicates.
- Handling: a unique constraint on (account, normalised URL) for live subscriptions. The second create returns the existing id, and the client remaps, as Todoist does with `temp_id_mapping`.

#### A8. Sign-in stopped halfway
Occasional. Damage high if half-merged. **Prevent by design (I4).**
- Trigger: app killed, network lost or browser closed during the first merge.
- Expects: either not signed in, or signed in and still catching up.
- Handling: 2.3, step 5 is one transaction. Push batches are repeatable.

#### A9. Sign-in on a shared or borrowed computer
Occasional. Damage high (privacy, polluted account). **Handle in v1.**
- Trigger: a library computer where the previous student left calendars in `localStorage` (`tc_web_workspace_v1`), or a friend's laptop.
- Expects: my account shows my data only, and nothing of mine stays behind.
- Handling: on the web, ask before adding local data to an account. Keep signed-in data out of the anonymous workspace. Sign-out on the web always removes the account's data, with no question.

#### A10. First push too large
Occasional. Damage high (sign-in never finishes). **Handle in v1.**
- Trigger: about 200 personal events plus checklists. At a few hundred bytes each, that passes 100 kB (INFER).
- OBSERVED: only migration reports set a JSON limit (`server/src/config/configure-main-app.ts:16-23`). body-parser's default is `100kb` ([README](https://github.com/expressjs/body-parser)).
- Expects: sign-in works however much data there is.
- Handling: at most 100 commands per request (Todoist's limit), a 1 MB limit on the sync route, and halve the batch on a 413 (CloudKit's advice for `limitExceeded`).

#### A11. Legacy Flutter import not finished
Occasional during the first months. Damage high. **Handle in v1.**
- Trigger: the student updates from v3 and signs in within the first launches. The importer can stay in progress for up to five launches (`mobile/src/features/legacy-migration/data/engine.ts:62, 301-308`).
- Expects: old data reaches the account.
- Handling: disable sign-in until the import has settled, with a short explanation. If records arrive later anyway, they are ordinary creates, because the importer keeps original ids.

#### A12. Pending server deletes at sign-in
Rare. Damage severe. **Prevent by design (I7).**
- Trigger: a calendar was removed offline, so its token waits in `userCalendars.pendingServerDeletes`. The student signs in, and the queue drains on the next foreground (`mobile/src/features/calendar-sources/data/user-calendars/pending-deletes.ts:182-201`). The queue checks only whether this phone still holds the token (lines 114-117).
- Expects: removing a calendar here does not break it elsewhere.
- Handling: the server guard in D1.

#### A13. More calendars than the web allows
Rare. Damage high, silent. **Handle in v1.**
- Trigger: more than 12 calendars after a union. The web drops the 13th when it loads (`web/src/modules/calendar/store/workspacePersistence.ts:152-164`). I found no limit in the phone or server code.
- Expects: the same list everywhere.
- Handling: one limit, enforced by the server when adding. Never truncate on read. Existing data above the limit stays readable.

#### A14. Two hand-made events that look the same
Occasional. Damage low. **Accept and document.**
- Trigger: the student typed "Dentist, Tuesday 10:00" on both devices.
- Expects: one event, but would understand two.
- Handling: keep both, because the ids differ. Deleting one is a tap.

#### A15. A calendar is being added during sign-in
Rare. Damage medium. **Handle in v1.**
- Trigger: the create, resolve and save chain (`mobile/src/features/calendar-sources/data/user-calendars/add-calendar.ts:97-110`) runs while the merge commits.
- Expects: the calendar is kept.
- Handling: the merge reads local rows inside its transaction. A row saved later goes through the normal write path and is queued.

### B. Identity and sessions

#### B1. A second account by mistake
Common. Damage high ("my data is gone"). **Handle in v1.**
- Trigger: Google on the phone, then "Sign in with Apple" with a hidden email on the iPad. The emails differ, so Keycloak creates a second user.
- OBSERVED: Apple's relay address is the same for one user across all apps of a team, and different from their real address ([Apple](https://developer.apple.com/documentation/signinwithapple/communicating-using-the-private-email-relay-service)).
- Expects: the same data, whichever button they press.
- Handling: (1) the Account screen always shows the provider and email. (2) A signed-in user can add another sign-in method. (3) After signing in to a brand new account, say "New account created" on that screen, with "Not what you expected?" next to it. (4) Repair path: sign out with Keep, sign in to the right account, choose Add. This needs no account-merge feature.

#### B2. Same email, different provider
Common. Damage medium. **Handle in v1.**
- Trigger: password account first, then Google with the same address.
- OBSERVED: the shared realm module forbids duplicate emails and trusts Google's email (`platform/terraform/modules/providers/keycloak/app-realm/main.tf:12, 147-155`). Keycloak's default first-login flow offers to link the accounts after email or password confirmation. Its docs call automatic linking of an existing local account "a potential security hole" ([server admin guide 26.8.4](https://www.keycloak.org/docs/latest/server_admin/index.html)).
- Expects: one account.
- Handling: keep the default confirm-and-link flow. Do not enable silent linking.

#### B3. Sign-out with unsent changes
Occasional. Damage high. **Handle in v1.** See 3.1.

#### B4. Kept data, then the same account
Common among those who sign out. Damage high if wrong. **Handle in v1.** See 3.2.

#### B5. Kept data, then another account
Occasional. Damage severe (one person's data in another's account). **Handle in v1 (I6, I7).** See 3.2.
- Extra trap: after "Add", the same UUIDs exist in two accounts. If the server used the record id alone as primary key, the insert would fail or would touch the first account's row. The key must be (account, record id).
- Both accounts then reference the same feed row. That is safe only if the calendar name belongs to the subscription (D9).

#### B6. Session expired for weeks
Common, every September. Damage high if data is dropped or if the student does not notice. **Handle in v1.**
- Trigger: the app is not opened during the summer.
- OBSERVED: Keycloak offline tokens must be used "at least once per thirty days or for the value of the Offline Session Idle". The per-client setting can only shorten that limit. The shared realm module sets normal sessions to 30 minutes idle and 10 hours maximum, or 7 days and 30 days with "remember me" (`app-realm/variables.tf:196-218`), and has no offline session setting.
- Expects: open the app in September and keep going.
- Handling: request `offline_access`. Set the realm's offline idle limit to about 400 days. When a refresh is refused, the state becomes `paused`: local data stays, edits queue up, and the Account row says "Sync paused, sign in again". No banner. Signing in to the same account resumes with the same queue and cursor.

#### B7. Account deleted from another device
Rare. Damage severe if phones wipe themselves. **Handle in v1.**
- Trigger: the student deletes the account on the laptop while the phone is signed in.
- Expects: the cloud copy is gone, and the phone still shows the timetable.
- Handling: nothing remote ever empties a phone. The phone moves to `kept`. The app cannot always tell deletion from expiry, because in both cases the refresh fails. So both use the same screen: "Signed out. Your data is still on this phone."

#### B8. A deleted account comes back
Rare. Damage severe (privacy promise broken). **Prevent by design.**
- Trigger: another device still holds a valid access token (5 minutes in the shared module, `main.tf:24`) and syncs just after the deletion. A server that creates the account row on first valid token would recreate it. The sibling app Quest provisions with `findOrCreate` (`quest/packages/backend/src/accounts/app-user.provisioner.ts:14-21`).
- Expects: deleted means deleted.
- Handling: keep a list of deleted Keycloak subjects and refuse them for longer than any token lives. Create an account row only on an explicit "start sync" call, never on an ordinary sync. Apply the same list after a database restore, as planned in lyrochat (`lyrochat/docs/projects/attachments/epics/E04-recovery-and-readiness/T08-deletion-and-restore-fences.md`).

#### B9. Provider account closed or revoked
Occasional. Damage high. **Handle in v1 (light).**
- Trigger: a university Google account is closed after graduation, or the student stops using Apple sign-in for the app. Apple sends `consent-revoked` and `account-deleted` events to a registered endpoint ([Apple](https://developer.apple.com/documentation/signinwithapple/processing-changes-for-sign-in-with-apple-accounts)).
- Expects: the timetable survives.
- Handling: adding a second sign-in method covers it. If the student is already locked out, the phone still has everything: Keep, new account, Add. Apple's rules for these events belong to the auth research.

#### B10. Keycloak is down
Rare. Damage medium. **Handle in v1.**
- Trigger: an outage of the shared Lyro Lab instance.
- Expects: the app does not care.
- Handling: a network or 5xx error on refresh is not a sign-out. Only a definite refusal (`invalid_grant`) pauses sync. The calendar feed sync must keep working without any account token.

#### B11. Refresh token used twice
Occasional if rotation is on. Damage medium (surprise sign-out). **Handle in v1.**
- Trigger: two requests refresh at once, or the answer to a refresh is lost.
- OBSERVED: with "Revoke Refresh Token" on, "you can use each offline token once only".
- Expects: to stay signed in.
- Handling: one refresh at a time per app. Save the new token before using it. If rotation is enabled, allow at least one reuse.

#### B12. Tokens outlive or miss the data
Common (reinstall, new phone). Damage high if wrong. **Prevent by design (I6).**
- Trigger: on iOS, keychain values can survive an uninstall, although Expo says never to rely on it. On Android, SecureStore values must not be restored from backup because they cannot be decrypted ([Expo](https://docs.expo.dev/versions/latest/sdk/securestore/)).
- Tokens without data: do a full pull and send nothing. Data without tokens: state `paused`.
- Handling: store tokens with a `THIS_DEVICE_ONLY` option so a backup cannot clone a session. `expo-secure-store` is not a dependency today.

#### B13. Lost or sold phone
Occasional. Damage high (privacy). **Handle in v1 (light), document the rest.**
- Trigger: phone lost while signed in.
- Expects: to cut it off from another device.
- Handling: "Sign out other devices" ends all sessions of the account. The lost phone keeps its local copy, like any app without remote wipe. Say so in the help text.

#### B14. Phone clock wrong during sign-in
Rare. Damage medium. **Handle in v1 (message only).**
- Trigger: the clock is a day off.
- OBSERVED: AppAuth, on iOS and Android, rejects an ID token issued more than 10 minutes away from device time ([iOS source](https://raw.githubusercontent.com/openid/AppAuth-iOS/master/Sources/AppAuthCore/OIDAuthorizationService.m)). NOT CHECKED: whether the library chosen for this project does the same.
- Handling: show "Check your phone's date and time" for this error. Decide when to refresh from the server's answer, not only from the device clock.

### C. Two devices change the same thing

#### C1. Same record, different fields
Occasional. Damage high with record-level merging. **Prevent by design (I2).**
- Trigger: a subject renamed on the phone and recoloured on the laptop.
- Expects: both changes.
- Handling: per-field changes.

#### C2. Same field
Rare. Damage low. **Accept and document.**
- Trigger: two titles for one personal event.
- Expects: the latest one.
- Handling: last to arrive wins, as in Figma and Firestore ("it's last write wins", [docs](https://firebase.google.com/docs/firestore/manage-data/enable-offline)). The server counts overwrites of a newer value so we can see how often this happens.

#### C3. Delete against edit
Rare. Damage medium. **Handle in v1.**
- Trigger: an event deleted on the laptop and edited on an offline phone.
- Expects: usually that deleted stays deleted.
- Handling: delete wins, as in WatermelonDB ("if locally changed, destroy anyway"). Chrome Sync does the opposite by default. I choose delete because it is an explicit act, and a returning item looks like a bug.

#### C4. Checklist reorder against a tick
Occasional. Damage high with record-level merging. **Prevent by design (I2).**
- Trigger: the student ticks a task on the phone and drags another one on the laptop.
- OBSERVED: a reorder rewrites `order` and `updatedAt` on **every** row (`mobile/src/features/event-checklists/data/repository.ts:67-77`), and removing an item does the same (`hooks.ts:140-149`). With "latest `updatedAt` wins per row", a drag would undo the tick.
- Expects: the tick stays.
- Handling: separate fields, and a position key that changes only on the moved item.

#### C5. Two items added at the same place
Occasional. Damage low. **Handle in v1.**
- Trigger: both devices add a task to the same class. Today both would get the order `count + 1`.
- Expects: both tasks, in a stable order.
- Handling: equal position keys are sorted by `uuid`. See 2.2 for inserting between equal keys.

#### C6. Both tick the same item
Common. Damage none. **Prevent by design.** Same value, same result. Tick against untick: last to arrive wins.

#### C7. Task added to an event deleted elsewhere
Rare. Damage low. **Handle in v1.**
- Trigger: the laptop deletes a personal event while an offline phone adds a task to it.
- OBSERVED: a local delete removes the event and its tasks together (`mobile/src/features/personal-events/data/repository.ts:95-111`).
- Expects: no orphan task.
- Handling: the server also deletes the children, as WatermelonDB advises, and answers "owner deleted" to late additions. The phone then drops the task. This applies only to personal events, never to school events (D7).

#### C8. Exam against "not an exam"
Rare. Damage high (missed exam) if contradictory. **Prevent by design.** One value per key; last to arrive wins.

#### C9. Hide against show
Rare. Damage medium. **Prevent by design.** One value per key; last to arrive wins.

#### C10. "Reset all subjects" with an old view
Rare. Damage medium. **Handle in v1.**
- Trigger: an offline phone resets everything while the laptop has added new styles.
- Expects: what was on screen is reset.
- Handling: the reset sends one clear per key the phone knows. Never send "delete everything".

#### C11. Undo after a remote change
Rare. Damage medium. **Handle in v1.**
- Trigger: a student taps Undo while a sync has just changed another subject.
- OBSERVED: undo restores the whole blob (`restoreExamOverrides`, `restoreSubjectRulesSnapshot` in `web/src/modules/calendar/store/calendarStore.ts:110-111, 124-125`, and the phone's exam undo), so it would also undo the remote change.
- Expects: only my last action is undone.
- Handling: undo writes back only the keys that action touched.

#### C12. Calendar renamed in two places
Occasional. Damage low. **Handle in v1.** Last to arrive wins, on the account's own name (D9).

#### C13. Long offline, then merge
Occasional. Damage medium. **Handle in v1.**
- Trigger: an old phone returns after months with a few edits.
- Expects: its edits count, and it does not bring back deleted things.
- Handling: tombstones are kept for the life of the account, so there is no "token too old" case. JMAP suggests 30 days of history and Google returns a 410, but our rows are tiny, so keeping them is cheaper than handling expiry.
- Accepted loss: an old edit that arrives late overwrites a newer value of the same field.

#### C14. Clock wrong by a day
Occasional. Damage severe with timestamp merging. **Prevent by design (I3).**
- Trigger: a manual clock or a flat battery.
- Expects: no effect.
- Handling: device time is never compared. The app already reasons this way for the Activity badge (`mobile/src/features/activity/data/repository.ts`, comment above `markActivityRead`).

#### C15. Missed change because of commit order
Occasional under load. Damage severe, silent. **Prevent by design (I3).**
- Trigger: two writes get numbers 10 and 11, and 11 commits first. A device reads up to 11 and never sees 10.
- Expects: to see everything.
- Handling: take the account counter row inside the write transaction, so writes for one account happen one after another. An `updatedAt` or global sequence cursor has this bug.

#### C16. A sync arrives while a form is open
Occasional. Damage medium. **Handle in v1.** The open form keeps its values and saves only what the student changed (C17). If the record was deleted meanwhile, saving creates a new one with a new id.

#### C17. The form saves every field
Common. Damage high (silent overwrite). **Handle in v1.**
- OBSERVED: saving a personal event writes the whole row (`personal-events/data/repository.ts:53-87`) and always sets a new `exportedAt` (`form/build.ts`).
- Trigger: the student opens an event, changes the colour and saves. Every field looks changed and overwrites the laptop's new title.
- Handling: compare with the values loaded when the form opened. No difference, no command.

#### C18. Undo of a deleted task
Common. Damage medium (the task vanishes again). **Handle in v1.**
- OBSERVED: the task list offers Undo after a delete, and restores the row with the **same** `uuid` (`mobile/src/features/tasks-hub/data/hooks.ts:253-291`).
- Trigger: the delete reaches the server before the student taps Undo. The id now has a permanent tombstone, so the server refuses the restored task and the next pull removes it.
- Expects: Undo works, with or without network.
- Handling: Undo recreates the task with a new `uuid`, and keeps its text, tick and position. Alternative: hold the delete until the Undo banner closes. That is weaker, because an app kill in between needs its own rule.

### D. Calendars and school feeds

#### D1. Removing a calendar destroys it for every device
Common. Damage severe and permanent. **Prevent by design (I7).**
- OBSERVED: on the phone, removing a calendar queues a server delete (`mobile/src/features/calendar-sources/data/user-calendars/actions.ts:34-53`). The endpoint "hard-deletes a calendar and all of its stored content", and holding the token is the only authorisation (`server/src/modules/calendar/controllers/calendar-v1.controller.ts:67-82`, `calendar.repository.ts:342-353`). The source URL lives only on that server row (`calendar.entity.ts:35`); the phone does not store it (`mobile/src/db/schema.ts:101-110`). The web removes locally only (`workspaceReducers.ts:153-163`).
- Trigger: any removal on a phone whose calendar is also on another device. This already affects a phone cloned from a backup today.
- Expects: removed from my list, recoverable by adding it again.
- Handling: (1) the server ignores the delete when any account references the calendar. This must be on the server, because installed versions keep calling the endpoint. (2) A signed-in client removes the subscription, never the feed. (3) Store the source URL with the subscription, so the feed row can be rebuilt.

#### D2. Removed on one device, wanted on another
Occasional. Damage medium. **Accept and document.**
- Trigger: the student wants the club calendar on the laptop only.
- Expects: some will expect "remove" to be local.
- Handling: remove means everywhere, and the confirmation says so: "Removed from all your devices". Hiding is the softer choice.

#### D3. Missing calendar in the sync answer
Occasional. Damage high. **Handle now, before sync.**
- OBSERVED: the server returns only the calendars it finds (`calendar.repository.ts:284-306`). The phone assumes "Held tokens always come back as calendars" (`mobile/src/features/calendar/data/sync/sync.ts:91-95`) and replaces the whole event table (`sync/repository.ts:58-76, 100-116`).
- Result with several calendars: the missing one stays in the list with no events and no error. With a single calendar: sync fails forever and the old timetable stays. The web keeps the old events silently (`workspaceReducers.ts:182-216`).
- Expects: to be told that this calendar no longer works.
- Handling: answer with a status for each token (`ok`, `not_found`, `stale`). Replace events only for calendars that came back. Show "This calendar is no longer available" on the calendar itself.

#### D4. Retention deletes a calendar in use
Occasional. Damage severe. **Prevent by design (I7).**
- Trigger: a student returns after a gap year. A calendar is deleted after 365 days without access (`server/src/config/constants.ts:64-67`), and only a calendar sync counts as access (`calendar-sync-all.service.ts:108-112`).
- Expects: the account still works.
- Handling: retention skips calendars referenced by an account. A separate rule for inactive accounts decides when the whole account goes.

#### D5. New school year, dead calendars
Common, every September. Damage medium. **Handle in v1 (light).**
- Trigger: last year's URL is empty or gone, and a new one is added.
- OBSERVED: an empty feed raises `NoCalendarEventsError` and old events are kept (`calendar-sync.service.ts:366`).
- Expects: to replace the old calendar without losing subject names and colours.
- Handling: subject styles are keyed by title, so they carry over. Adding and removing travel as normal changes. A "replace the link" action would keep the subscription; that is a later improvement.

#### D6. Old name-based hiding affects the new year
Occasional. Damage high (classes silently missing). **Accept and document in v1.**
- Trigger: "Anglais" was hidden by name last year. This year's "Anglais" is hidden too. Sync makes the choice outlive the phone.
- Expects: new classes are visible.
- Handling: the hidden events screen already lists names. Cheap improvement: after adding a calendar, say "1 hidden name also applies here".

#### D7. Event UIDs change
Common at some schools. Damage medium. **Handle in v1 (light), repair later.**
- OBSERVED: when a feed has no UID, the server builds one from title and start time (`server/src/modules/fetch/pipes/generate-uid-pipe.ts:6-20`), so moving a class changes its identity. The server also knows that some providers change every UID on each request (`detect-bad-ical-implementation.ts:5-14`). iCalendar requires a persistent UID ([RFC 5545](https://www.rfc-editor.org/rfc/rfc5545.txt)), but feeds break the rule.
- Trigger: any refresh of such a feed. Tasks, single hides and single exam choices lose their class. This exists today on one device.
- Expects: the task follows the class.
- Handling: store a small anchor with each UID-keyed record: title, start time, subject key. An orphan task can then still show "Maths, Tuesday 10:00", and a later version can reattach it. Never delete UID-keyed records because the event is absent (I1).

#### D8. Same UID in two calendars
Occasional. Damage low. **Accept and document.** Two groups share a lecture, so a hide or a task applies to both. That is usually what the student wants, and the phone already works this way (`sync/repository.ts:78-83`).

#### D9. Renaming affects strangers
Rare. Damage medium. **Prevent by design (I7).**
- OBSERVED: a rename "is visible to every holder of that token, and the last write wins" (`calendar-v1.controller.ts:47-48`), and each sync writes the server name back (`sync.ts:123-132`).
- Trigger: two accounts reference one feed after B5, or after server URL matching.
- Handling: for signed-in users the name is a field of the subscription. The feed row's name is only a default. The feed name sync must not overwrite it.

#### D10. Feed fails on one device only
Common. Damage low. **Prevent by design.** The server fetches the feed, so all devices of an account share one result. Local network failure keeps the last good events, as today.

#### D11. Old events fall out of the feed
Common. Damage low. **Accept and document.** ADE exports cover 12 months back and 12 ahead (`server/src/modules/fetch/renamers/ade-export-window.ts:1-2`). Records for older events stay as small orphans, within quota (E5).

#### D12. Subject colours differ between devices
Common until A5 is handled. Damage low. **Prevent by design.** One feed row gives one set of random colours. When A5 maps a duplicate, one device's default colours change once. Colours chosen by the student are kept.

#### D13. Lost answer when adding a calendar
Occasional. Damage medium. **Handle in v1.**
- OBSERVED: the phone's retry memory is in the screen, so an app restart forgets it (`add-calendar.ts:50-90`). The server creates a new row on each call.
- Expects: one calendar.
- Handling: a command UUID on create, and the unique URL constraint from A7.

### E. Network, storage and server

#### E1. App killed mid-sync
Common. Damage severe if state is split. **Prevent by design (I2, I4).**
- During push: the queue entry stays until the server confirms it, then is repeated safely.
- During pull: data and cursor commit together or not at all.
- OBSERVED: hidden events and exam choices are MMKV strings (`mobile/src/storage/index.ts:46-47`), outside any SQLite transaction. This is why they must move.

#### E2. Database error mid-apply
Rare. Damage high. **Handle in v1.**
- Trigger: full disk, or one record the database refuses.
- Expects: the rest keeps working.
- Handling: validate each record before the transaction. An invalid record is skipped, logged by type and id only, and stored in a "not understood" table so the cursor can move. A full disk rolls back and retries later.

#### E3. Response lost after commit
Common. Damage medium. **Prevent by design (I2).**
- Handling: the same UUID returns the original result. Todoist remembers UUIDs for at least 14 days. Keep ours for 90, because phones stay offline longer. After that, creates and deletes are still harmless to repeat by nature, and a field write can only restore an older value.

#### E4. One bad command blocks the queue
Occasional. Damage high (sync silently stuck). **Handle in v1 (I9).**
- Trigger: a validation bug or a limit reached.
- Expects: everything else syncs.
- Handling: results per command. Permanent refusals move to a "not saved" list, visible on the Account screen with a count. Temporary errors stop the batch and are retried with the same UUIDs.

#### E5. Quota exceeded
Rare. Damage medium. **Handle in v1.**
- Trigger: abuse, a script, or years of orphans.
- Expects: a clear message and no local loss.
- Handling: per-account limits, checked on create only. Proposal: 30 calendars, 5,000 personal events, 20,000 checklist items, 10,000 hidden or exam entries, 2,000 subjects. Refuse that command only (JMAP has a per-record `overQuota` error). Deletes and edits always pass.

#### E6. Corrupt or malicious payload
Rare. Damage severe without limits. **Handle in v1.**
- Trigger: a client bug, or a stolen session that deletes everything.
- Handling:
  - Strict types, lengths and date ranges per field. Keys such as event UIDs are data, never object property names.
  - The account always comes from the token, never from the body.
  - Deleted content is kept 30 days on the server, so support can restore after a mass delete, then blanked.
  - Count deletes per request and alert when one request removes most of an account.
  - Feed URLs can contain credentials. Keep them out of logs, as the delete endpoint already does for tokens.

#### E7. Wi-Fi login page answers instead of the server
Common on campus. Damage severe if read as "empty". **Prevent by design (I1).**
- OBSERVED: the calendar sync already guards against it (`sync.ts:91-95`).
- Handling: require JSON, the expected schema and the epoch field. Anything else is a network error.

#### E8. Server restored from a backup
Very rare. Damage severe. **Handle in v1 (small).**
- Trigger: a database restore. Cursors on phones are now ahead of the server, so new changes are never seen.
- Expects: nothing noticeable.
- Handling: the restore runbook changes the epoch. A client that sees a new epoch runs the full merge (2.3). Phones then give back what the server lost. Items deleted since the backup may return. IMAP solves the same problem with UIDVALIDITY.

#### E9. Partial pages
Occasional. Damage medium. **Handle in v1.**
- Trigger: a long pull is cut after page 2 of 5.
- Handling: each page commits with its own cursor, as RFC 6578 describes for truncated results. A task may arrive before its event, so references stay soft, as they are today.

#### E10. Everyone syncs at 8:00 in September
Common. Damage medium. **Handle in v1.** Random delay on automatic syncs, backoff with jitter, `Retry-After`, and a cheap "nothing changed" answer. A slow account sync must never delay the timetable.

#### E11. Sync does not run because the app stays open
Common. Damage medium. **Handle in v1.**
- OBSERVED: after one good pass, returning to the app does not sync again (`mobile/src/features/calendar/data/sync/startup.ts:29-30, 75`).
- Expects: a change made on the laptop appears when the phone is opened.
- Handling: account sync needs its own triggers: launch, return to foreground, network back, a few seconds after a local change, and pull to refresh. The web uses focus and an interval.

#### E12. Deploy with two server versions
Occasional. Damage medium. **Handle in v1.** Only additive schema changes while both versions run. Deploy the server before the clients that need it.

#### E13. Phone uninstalled with unsent changes
Rare. Damage medium. **Accept and document.** The changes are gone unless the OS backup has them.

#### E14. Corrupt local blob reads as empty
Rare. Damage severe with diff-based sync. **Prevent by design (I1, I2).**
- OBSERVED: a corrupt hidden set reads as an empty set (`mobile/src/features/hidden-events/data/store.ts:15-18`), exam choices do the same, and an unreadable web workspace becomes an empty one (`workspacePersistence.ts:199-201`).
- Trigger: a sync that compares "before" and "after" would send hundreds of removals.
- Handling: record commands at the moment of the action. Never compute them by comparing snapshots.

### F. Versions, web and environments

#### F1. Old app meets newer data
Common. Damage severe if it rewrites the record. **Prevent by design (I9).**
- Trigger: the laptop uses a new field; the phone has not updated.
- Expects: the phone ignores it and does not destroy it.
- Handling: patches contain only changed, known fields. An unknown value of a known field is read-only. An unknown record type is skipped.
- Trap: the cursor has moved past the skipped records. After an app update they would never arrive. So a newer `schema_version` triggers a full pull.

#### F2. New app meets an old server
Occasional. Damage high. **Handle in v1.**
- OBSERVED: the global validation rejects a request with any unknown field (`configure-main-app.ts:24-30`, `forbidNonWhitelisted: true`), so one new field would fail a whole batch.
- Handling: on the sync route, refuse only the command that has the unknown field, and retry it after a delay.

#### F3. Version too old to sync safely
Rare. Damage medium. **Handle in v1.** The server can answer "update required". Sync pauses and local use continues. Ship this in the first version, because it cannot be added to installed apps later.

#### F4. Web tab open for days
Common. Damage medium. **Handle in v1.**
- Trigger: a pinned tab with old code and old data.
- Expects: fresh data when they come back.
- Handling: refetch on focus. If the server says the client is too old, reload when no form is open.

#### F5. Several tabs
Common. Damage high with whole-state writes. **Prevent by design when signed in.**
- OBSERVED: each change rewrites the whole workspace, and other tabs reload on the `storage` event (`workspacePersistence.ts:251-266`, `calendarStore.ts:165-175`). Two quick changes in two tabs can lose one.
- Handling: when signed in, each tab sends its own field-level commands to the server. There is no shared blob and no shared queue.

#### F6. Browser deletes local data
Common on Safari. Damage high for unsent web edits. **Prevent by design when signed in.**
- OBSERVED: Safari deletes script-writable storage after seven days of browser use without interaction with the site ([WebKit](https://webkit.org/blog/10218/full-third-party-cookie-blocking-and-more/)).
- Handling: signed-in web edits are online-only, so the browser never holds the only copy. Cost: with no network, a laptop can view but not edit, and the page must say so.

#### F7. Private window or blocked storage
Occasional. Damage low. **Accept and document.** The session lasts as long as the window. Nothing is unsent, so nothing is lost.

#### F8. Environment switch
Very rare for students, common for testers. Damage severe if read as deletes. **Prevent by design (I1, I6).**
- OBSERVED: a switch wipes seven tables (`mobile/src/db/reset.ts:34-50`) and has a registry for session cleanup with no participant found (`mobile/src/features/environment/data/session-reset.ts`).
- Handling: sign out first, with the same unsent-changes warning. Register the sync session as a participant. Tokens and sync state are bound to an environment.

#### F9. Phone and web clean text differently
Occasional. Damage medium (endless rewriting). **Prevent by design.**
- OBSERVED: the subject key function is identical on both sides (`mobile/src/features/subject-customization/data/normalize.ts:19-27`, `web/src/modules/calendar/business/subjectOverrides.ts:67-75`). Shortening differs: the phone never cuts inside a joined emoji (`mobile/src/features/subject-customization/data/types.ts:63-83`), while the web cuts at any code point, and cuts the emoji field at 8 (`subjectOverrides.ts:85-102`).
- Handling: one shared package for keys, limits and cleaning, with shared test cases. Clean on input only, never on read.

#### F10. Several time zones
Occasional (exchange students). Damage medium. **Accept and document.**
- Trigger: a personal event created in Paris and viewed in Montreal.
- Handling: personal events are instants, so both devices show the same moment in their own zone. The display zone stays a device setting. An "always 10:00" event is not supported today, and sync does not change that.

#### F11. JavaScript update rolled back
Rare. Damage high. **Handle in v1.** The app uses `expo-updates` (`mobile/app.config.ts:281`), so older code can meet a newer local database (INFER). Keep local migrations additive, and pause sync when the stored `schema_version` is newer than the code.

#### F12. Legacy Flutter app still in use
Occasional. Damage high if tokens change. **Handle in v1.** An old phone keeps using a calendar token without an account. Never rotate or delete a token because an account took over the feed.

### G. Notifications, reminders and other derived things

#### G1. The same push on two devices
Common. Damage low. **Accept and document.** Phone and tablet both notify, like any calendar app. Each device has its own switch.

#### G2. Pushes for a calendar removed elsewhere
Common. Damage medium. **Handle in v1.**
- OBSERVED: the push registration is per device and carries the full list of calendar ids (`mobile/src/features/notifications/data/notification-sync-runtime.ts`).
- Trigger: a calendar is removed on the laptop; the phone still receives its changes.
- Handling: when a pull changes the calendar list, mark the push registration for renewal with the existing mechanism.

#### G3. Reminder for a deleted event
Common. Damage medium. **Accept and document.**
- OBSERVED: reminders are planned up to 10 days ahead and only updated while the app runs (`mobile/src/features/class-reminders/data/planner.ts:28`, `runtime.ts:134-243`).
- Trigger: an event is deleted on the laptop, and the phone is not opened before the reminder.
- Expects: no reminder.
- Handling: reconcile after every pull. A background refresh can narrow the gap later. Real-time is not required.

#### G4. Sign-out leaves traces
Occasional. Damage high (privacy). **Handle in v1.**
- Trigger: "Remove", then the widget still shows classes or a reminder fires.
- If "Remove" happens offline, the server still has the push registration. Pushes can arrive until the journal is sent, so the journal must survive the wipe.
- Handling: reuse `resetDeviceScheduleSurfaces` and `cancelAllClassReminders`. Also clear recent searches, the feedback email and the school choice. Test that nothing remains (P11).

#### G5. Unread badge differs
Common. Damage low. **Handle in v1.** Sync the read position only, and keep the highest value. Each device computes its own count.

#### G6. A synced change marks everything as edited
Rare. Damage medium. **Handle in v1.**
- OBSERVED: writes to some keys, including hidden events, are recorded as user edits for the legacy importer (`mobile/src/storage/migration-integrity.ts:4-12`).
- Trigger: a pull writes through the same function as a tap.
- Handling: separate the paths. A pull must not create commands, mark fields as changed, or record an edit.

### Verdicts at a glance

92 cases.

| Verdict | Count | Cases |
| --- | --- | --- |
| Prevent by design | 27 | A2, A4, A8, A12, B8, B12, C1, C4, C6, C8, C9, C14, C15, D1, D4, D9, D10, D12, E1, E3, E7, E14, F1, F5, F6, F8, F9 |
| Handle now, before sync | 1 | D3 |
| Handle in v1 | 46 | A1, A3, A5, A7, A9, A10, A11, A13, A15, B1, B2, B3, B4, B5, B6, B7, B10, B11, C3, C5, C7, C10, C11, C12, C13, C16, C17, C18, D13, E2, E4, E5, E6, E9, E10, E11, E12, F2, F3, F4, F11, F12, G2, G4, G5, G6 |
| Handle in v1, light version | 6 | B9, B13, B14, D5, D7, E8 |
| Accept and document | 12 | A6, A14, C2, D2, D6, D8, D11, E13, F7, F10, G1, G3 |

---

## 5. Test plan

### 5.1 Shape

Dropbox rebuilt its sync engine around the idea "Design away invalid system states", then tested it with seeded random runs: "tens of millions" every night ([article](https://dropbox.tech/infrastructure/-testing-our-new-sync-engine)). We can copy the method at a small scale.

| Layer | What runs | When |
| --- | --- | --- |
| 1. Merge functions | fast-check on pure functions | Every PR |
| 2. Simulator | 2 to 4 devices, 1 to 2 accounts, 1 server, one process | Every PR (short), nightly (long) |
| 3. Real server | The same scripts against NestJS and a disposable Postgres | Nightly |
| 4. Old clients | Recorded requests of each released version against today's server | Every PR |
| 5. Real devices | Six manual or Maestro flows | Before release |

What exists today: the mobile tests already run committed migrations on real SQLite through `node:sqlite` (`mobile/src/db/migrations.sqlite.test.ts`, `mobile/src/features/subject-customization/data/repository.sqlite.test.ts`). fast-check is not in the workspace yet.

### 5.2 The simulator

- **Device**: the real client sync code and repositories on an in-memory SQLite database, with its own clock, storage and network switch.
- **Server**: a small in-memory implementation for PRs, and the real one nightly. Both run the same script, and their results are compared.
- **Model**: about 150 lines that apply accepted commands in server order. It is the reference for "what should be there".
- **Time and network are simulated.** Nothing reads the real clock, and every random choice comes from the seed.

fast-check supplies the scripts (`fc.commands` with `asyncModelRun`), shrinks a failing script to a short one, and explores request interleavings with `scheduledModelRun` ([model-based testing](https://fast-check.dev/docs/advanced/model-based-testing/), [race conditions](https://fast-check.dev/docs/advanced/race-conditions/)).

### 5.3 Commands

| Group | Commands |
| --- | --- |
| Student | add, remove, rename, hide calendar; create, edit (random subset of fields), delete event; add, tick, edit, move, delete task; hide and show by id or name; set and clear exam; set and clear subject fields; reset all; undo; mark activity read |
| Account | sign in to A or B; sign out with keep or remove; choose add, remove or cancel; expire session; delete account |
| Network | offline, online, lose response, repeat request, delay, HTML instead of JSON, cut after page n |
| Crash | kill before or after each transaction; fail the nth SQL statement; disk full; corrupt a local blob |
| Device | backup and restore to another device, change clock by up to 2 days, upgrade app, roll back JavaScript, switch environment |
| Server | restore from snapshot, run retention, reach a quota, run two versions |
| Feed | change UIDs, go empty, fail, new school year, same URL imported twice |

### 5.4 Properties

"Settled" means: all devices online, sessions valid, sync until nothing is left to send.

| Id | Property | Main cases |
| --- | --- | --- |
| P1 | **Convergence.** After settling, all devices of an account show the same synced data as the server and the model. | C1 to C18 |
| P2 | **No silent loss.** Every record ever created is still there, or was deleted by a person using that account, or the person confirmed losing it. | A1 to A8, C18, D1, D4, E1 |
| P3 | **No return.** Once the server accepts a delete, that id never becomes live again, except after a server restore. | C3, C13 |
| P4 | **Independent fields.** If two devices change different fields, both changes survive. | C1, C4, C17 |
| P5 | **Repeat safety.** Repeating any request any number of times changes nothing. | E3, A4 |
| P6 | **Isolation.** Data created under account A appears in account B only after an explicit "Add". | A9, B5 |
| P7 | **My edit stays.** After a local edit, the device shows it until a later change to the same field is accepted by the server. | I5 |
| P8 | **It finishes.** Settling takes a bounded number of rounds, and one refused command does not stop the others. | E4, F9 |
| P9 | **Clocks do not matter.** The same script with different clock offsets gives the same final data. | C14 |
| P10 | **Membership does not depend on sign-in order.** After first merges in any order, the same set of records exists. Only tied field values may differ. | A3, A7 |
| P11 | **Sign-out does what it says.** Keep leaves the visible data identical. Remove leaves no row, token, reminder or widget. Neither sends a delete. | B3, G4 |
| P12 | **Unknown data survives.** An old client that edits a record leaves fields it does not know unchanged on the server. | F1 |
| P13 | **Derived things follow.** After a pull, reminders and push registration match the current calendars and events. | G2, G3 |

P1 alone is not enough. As Dropbox notes, a sync that deletes everything also converges. P2 is the property that protects students.

### 5.5 Prove that the tests can fail

Plant each of these bugs on a branch or behind a test switch. The simulator must find each one within the nightly budget:

1. Latest row wins instead of latest field (C4).
2. The cursor is saved before the data (E1).
3. A record missing from a full pull is deleted locally (I1).
4. The server does not remember command UUIDs (E3).
5. The server key is the record id alone (B5).
6. Position is renumbered for all items (C4).
7. The cursor uses commit time instead of the account counter (C15).
8. Start and end merge separately (2.2).
9. Deletes made in the `kept` state are sent (3.2).
10. A pull creates new commands (G6).
11. Undo restores a deleted task under its old id (C18).

If one survives, the generator is too weak. Fix the generator before trusting green runs.

### 5.6 Budget and practice

- PR: about 500 scripts of up to 60 commands. Target: under two minutes (NOT CHECKED; measure on the first version).
- Nightly: at least 100,000 scripts, and a smaller number on the real server.
- Always print seed, path and `replayPath`. Save each failure as a permanent regression test.
- Add production counters that match the properties: refused commands, overwritten newer values, epoch mismatches, orphans, devices with a queue older than 7 days.

### 5.7 Real device flows

1. Main phone signs in, then a new phone and the web show the same data.
2. iPhone restored from iCloud while the old phone stays in use. Same on Android.
3. Airplane mode for a day with edits on both sides.
4. Kill the app during the first merge, three times.
5. Sign out with Keep and unsent edits, sign in to another account, choose Add. Repeat with Cancel and Remove.
6. Delete the account on the web while the phone is offline, then bring the phone back.

---

## 6. Not checked

- Production data: number of calendars, personal events, tasks, duplicate feeds, feeds without UIDs. All ratings and size estimates are therefore guesses.
- ADE and Hyperplanning UID behaviour. The repository has no real samples, so D7's "some schools" rests on the server's own detection code.
- Whether the phone hides events when the newest of two duplicate calendars is hidden (A5). I read the code but did not run it.
- The auth library to be used, and how it treats clock errors, token rotation and private browser sessions.
- OneDrive-style mass delete detection. I found only community threads, no official page, so I do not cite it as a precedent.
- The other researchers' files. R07 and R09 appeared while I was finishing. I did not read them, so that this file stays independent.

## 7. What would change my mind

- **Many tied values at first merge.** If more than a few percent of first merges have different values for the same field, use the newer `updatedAt` for that one merge, limited to the server's time, instead of "cloud wins".
- **Frequent overwrites of newer values** (the C2 counter). Then compare base versions and keep the newer edit for long notes.
- **Students who need to edit on the web offline.** Then the web needs a queue, one leader tab, and all F5 and F6 cases return. I would rather adopt a maintained sync library than build that.
- **A sync library chosen by the plan** that already gives I2 to I5. Then keep the invariants as acceptance tests and drop our own code for them.
- **Real accounts above roughly 5,000 records.** Then a full pull on every upgrade and permanent tombstones need a second look.
- **Evidence that students delete by mistake.** Then a "recently deleted" screen is worth building on top of the 30-day server copy.

## 8. Open questions

| # | Question | My default |
| --- | --- | --- |
| 1 | Does "remove calendar" mean everywhere? | Yes. Say so in the confirmation. |
| 2 | Is "calendar visible" shared or per device? | Shared. It also drives reminders and widgets on each phone. |
| 3 | Do theme, language and views sync? | No, not in v1. |
| 4 | Do items deleted while signed out come back at the next sign-in? | Yes. It is the safe side. |
| 5 | Should an unconnected phone with data ask before joining an account that already has data? | No. State the counts on the sign-in screen and add everything. |
| 6 | Does web sign-out ask keep or remove, like the phone? | No. It always removes, because computers are shared more often. |
| 7 | How does a student learn that sync is paused, given "no nudges"? | A line in the Account row only. Risk: some will think they are backed up when they are not. |
| 8 | How long may an inactive account live? | 24 months, with an email before deletion. Privacy research should confirm. |
| 9 | How long is deleted content recoverable by support? | 30 days, then blanked. Mention it in the privacy text. Account deletion skips this delay. |
| 10 | Is a 400-day offline session acceptable for security? | Yes for timetable data, together with "Sign out other devices". |
| 11 | Can the calendar delete guard ship before the rest of sync? | It cannot be complete, because no account exists yet to reference a calendar. Ship D3 now, and D1 with the first account table. |
