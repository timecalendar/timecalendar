# R10. Gap hunt: contradictions, load-bearing claims and what twelve reports still miss

Lens: completeness critic. I read R01 to R09 and S01 to S03 in full, then checked the claims the plan rests on.
Date of all checks: 2026-12-23. Code: `origin/main` at `02f4ed27`, cited as `path:line` from the repository root. `platform/` and `nest-shared/` are sibling repositories.
Labels: **OBSERVED** (read or run by me), **INFER** (my reasoning), **NOT CHECKED**. Reports are cited by id and section, with a line number where it helps.

## Summary

1. **The merge rule everyone would copy loses data.** R06 section 2.3 uses one algorithm for first sign-in, app update and server restore. As written, it brings back notes a student cleared and drops edits confirmed just before a restore. I reproduced both in a small model. The fix is one revision number per local record.
2. **Calendar identity is not settled, and the code forbids the most popular answer.** On the phone, the local calendar id must equal the server calendar id, or all its events are silently filtered out. A client-made UUID (R01, R06) needs a mapping column.
3. **Two reports treat the calendar purge and hard delete as live in production. They are not.** Production runs a build without either. This is a window: the meaning of "delete calendar" can still change before any installed app depends on it.
4. **"Nobody has asked for this" (R09) is wrong.** A French App Store review from 2023-10-25 asks for sync between devices. One review is still thin demand.
5. **"Existing uuid" as a record id (R04) is wrong.** Items imported from the old Flutter app may carry any text up to 512 bytes. R04's id rule would reject them.
6. **"Same feed, same event ids" is true for most feeds, not all.** The server itself detects schools that change every id on every request.
7. The reports disagree on 39 points. Evidence settles 15, one stays open (the live database version), and 23 are judgement calls with a ruling and a reason.
8. New edge cases worth covering: text Postgres refuses, notes longer than the proposed limits, imported "deleted" flags, a school parser change of our own that renames every key, and a Keycloak outage that answers 401 to valid sessions.
9. The best missing feature needs no account: refresh calendars when the app returns to the front. The best missing question is about alerts: a class the student hid still sends a push today, because the server knows nothing about hidden classes.
10. Fifteen decisions cannot be changed cheaply after the first real user. Section 6 lists them with a default for each.

## Recommendations, ranked by confidence

| # | Recommendation | Confidence | Section |
| --- | --- | --- | --- |
| 1 | Replace the single full-merge rule. "Fill empty fields from the phone" applies only to records the account never confirmed. After a restore, records confirmed later than the restore point are sent again. | Very high (modelled) | 1.1 |
| 2 | Decide calendar identity before any schema work: a subscription id of its own, plus the server calendar id as a replaceable field. The phone swaps the local calendar id inside one transaction. | Very high (code) | 1.2, K2 |
| 3 | Before #706 reaches production, turn "delete calendar" into "forget after 30 days unless someone still uses it". Old apps then stay harmless for ever. | High | 1.2, K3 |
| 4 | Accept any id the legacy import can produce: text up to 512 bytes, trimmed. Hash it for the key if a short key is wanted, and keep the raw value. | Very high (code and SQL) | 1.2, K5 |
| 5 | Clean text on the client and check it per change on the server: no NUL, no broken emoji halves, NFC form. One bad character must never fail a batch. | Very high (SQL) | 3.2 |
| 6 | Set limits above what phones already hold, count batches in bytes, and keep an over-limit item local with a visible reason. | High | 3.2 |
| 7 | Freeze event ids and cleaned titles with fixture tests on the server. They become keys of cloud data. | High | 3.1 |
| 8 | Ask one question when both the phone and the account hold data, and show calendar names. Ask nothing in every other case. | Medium-high | 1.3, J11 |
| 9 | Keep tombstones for the life of the account. Blank their content after 30 days. | Medium-high | 1.3, J4 and J5 |
| 10 | Fix "hidden class still alerts" without the account first, or decide openly to leave it. | Medium | 5 |

---

## 1. Contradictions

### 1.1 The one that would lose data: what a full merge does

Four reports describe the full merge and they do not agree.

> R06 section 2.3, step 4: "a field with an unsent local change keeps the local value. Every other field takes the cloud value. **Local fills fields that are empty in the cloud.**" It is "used for first sign-in, return with kept data, app upgrade with a new sync schema, and a server epoch change".

> R08 section 6.2: after a restore the client "pushes every local row and tombstone the server lacks **or holds in an older version**".

> R01 section 5, trap 9: "If it changed, clients run the first sign-in merge, not a plain full sync". Its first sign-in merge (section 4.6) keeps the account's value and fills "its empty fields from the device".

> R04 section 4.5: on a reset the client "deletes local records that were synced before, have no pending edit and are missing from the download", yet after a restore "the server heals from the phones".

I ran a small model of R06's step 4 on three situations (OBSERVED, model only, not the app):

| Situation | R06's rule (and R01's, after a restore) | Revision-aware rule |
| --- | --- | --- |
| The tablet clears a note and un-hides a class. The phone is one pull behind, then updates its app and does a full pull. | The note comes back and the class is hidden again, **on every device** | Stays cleared |
| A title is edited and confirmed at revision 9. The database is restored to revision 7. | The old title replaces the new one, and nothing is sent | The new title is sent again |
| True first sign-in: the account has no note, the phone has one. | The phone fills the gap | Same |

Why it matters: the first row needs no accident. R01 R15 asks for a full sync about once a week and after each schema change, and R06 F1 asks for one after an app update. R01's weekly full sync does not fill gaps, so it is safe. R06's is not.

**Ruling (evidence plus reasoning):** R08 is right about the restore. None of them handles cleared fields. A safe rule needs three things that no report lists together:

- **Three states per field:** never set, set, and cleared. A cleared field is a value with a revision, not a gap.
- **The last confirmed revision, stored with each local record.** Zero means the account never confirmed it. Only those records may fill gaps or join a union of hidden classes.
- **A restore point per account.** The runbook stores the head revision at restore time next to the new epoch. A local record confirmed above that point was lost by the restore and is sent again. Comparing revisions across epochs without this point is wrong, because the restored server reuses the numbers (R08 section 6.1, step 2).

R04 contradicts itself: a phone that deletes the clean rows missing from a restored server cannot heal it. Its "reset" must keep them.

### 1.2 Settled by reading the code or an official source

**K1. Do two imports of one feed give the same event ids?**
R01 section 4.4: they "match across devices, even when the same feed was imported under two tokens". R04 recommendation 8: "Event uids are the same across duplicate rows". R03 section 4.2 lists feeds with random ids as an exception.
**R03 is right.** The server keeps the feed's id, or builds one from title and start (`server/src/modules/fetch/pipes/generate-uid-pipe.ts:6-20`). It also has a detector for providers that change every id on every request (`server/src/modules/calendar-log/models/change-detection/detect-bad-ical-implementation.ts:5-14`). For those feeds a hidden class or a task is already lost at each refresh on one phone. The share of such feeds is unknown.

**K2. What identifies a calendar?**
R01 section 4.4: "client UUID". R06 section 2.2: "UUID made when added". R02 section 8: "Use the token". R03 section 1 and R04 section 4.2: "server calendar id".
**The code decides against a bare client UUID.** `commitSync` keeps only the events whose calendar id is in the local list (`mobile/src/features/calendar/data/sync/repository.ts:58-76`), and the server sends its own `calendar.id` (`mobile/src/features/calendar/data/sync/sync.ts:98-102`). The push subscription also needs the server id (a version 4 UUID). The name update uses the same id (`sync.ts:123-132`).
A pure server id has its own problem: merging duplicates (R04 section 6.3) or re-creating a calendar from its stored URL (R03 H5) changes it, and the old id has a permanent tombstone.
My ruling: a separate subscription id for sync, with the server calendar id as a field that may change. When it changes, the phone rewrites the calendar id, its cached events and its activity rows in one transaction, then renews its push subscription.

**K3. Are the 365-day purge and the hard delete live today?**
R03 line 12: "since 11 December a nightly job does the same after 365 days without use". R06 D1 and D4 describe both as present behaviour. R04 section 1.6 and R08 section 1.1 say #706 is not in production.
**R04 and R08 are right.** Production runs `main-c7e9d910` (`platform`, timecalendar-production `values.yaml`). At that commit the calendar controller has only `PATCH :token` and there is no `data-retention` module. `git merge-base` confirms that #706 (`acaaaf08`) is not an ancestor. It is in preprod. The background refresh is also off in production (`SYNC_CALENDARS_CRON: ""`).
R04 already notes that the rules "can still change before they reach production". I would use that window fully. R08 section 4.2 fears old apps that "will keep calling the anonymous endpoint for years". If the endpoint becomes a delayed delete before its first production deploy, no released app can ever destroy a shared calendar, with or without an account. The policy sentence about deletion then needs "within 30 days".

**K4. Which change added the delete endpoint?**
R08 points to #712. **Wrong:** it came with #706 (`acaaaf08`). #712 (`7e177c91`) is a mobile and store-text fix.

**K5. Are personal event and task ids UUIDs?**
R04 section 4.2: "existing uuid", with a `record_id` check of `^[A-Za-z0-9_.-]{1,64}$`. R03 section 2.7: any string up to 512.
**R03 is right.** The import accepts any non-empty text up to 512 bytes (`mobile/src/features/legacy-migration/data/normalize.ts:86`). I ran R04's check in PostgreSQL 14: it rejects `abc@timecalendar.app`, ids with accents and long school ids. Under R04, the oldest and most loyal users would have items that never sync.

**K6. Does a personal event have a modification date?**
R02 section 1, R04 section 4.2 and R09 section 6: none. R03 M3: `exportedAt`, "in effect".
**Both are half right.** No column has that name, but every save writes the current time to `exportedAt` (`mobile/src/features/personal-events/form/build.ts:7-10,29`). It moves on every save, even with no change (R06 C17). It is not needed if the server orders changes.

**K7. Do tasks reference a calendar?**
**No.** They hold only an event id (`mobile/src/db/schema.ts`, `checklist_items`). R03 section 2.8 is right. Removing a calendar therefore leaves its tasks in place, invisible (`calendar-sources/data/user-calendars/repository.ts:55-60`, `tasks-hub/data/selectors.ts`, `joinTasks`).

**K8. Has anyone asked for sync?**
R09 line 8: "Nobody has asked for this in public." R07 line 13: "1 of 34 written French App Store reviews asks for sync between devices."
**R07 is right.** Apple's public review feed returns 34 French reviews. One, three stars, 2023-10-25, says: "Dommage qu'on ne puisse pas le synchroniser entre nos appareils". R09's "0 of 37" describes its own sample of 11 App Store reviews. Its wider point, thin demand, still stands.

**K9. Can anything but an account carry data from iPhone to Android?**
R07 section 2.2: "The one phone change OS backup cannot cover". R09 section 2.4: both systems can now do it.
**R09 is right in principle.** Apple documents one-time transfer to other platforms through an app extension from iOS 26.1 ([AppMigrationKit](https://developer.apple.com/documentation/appmigrationkit)). Android documents `cross-platform-transfer` rules from Android 16 QPR2 ([backup guide](https://developer.android.com/identity/data/autobackup)). TimeCalendar enables neither: its rules cover only cloud backup and device transfer (`mobile/plugins/with-android-backup.js:24-38`). It works only during a transfer between two working phones. A broken phone still needs an account.

**K10. How long can a session sleep?**
R05 R3: 365 days. R06 recommendation 9: about 400. R08 R16: about 180. R07: "months".
**The mechanism is settled:** Keycloak's default is 30 days, and a client setting can only be shorter than the realm's ([server admin guide](https://www.keycloak.org/docs/latest/server_admin/index.html)). The shared realm module sets nothing, so 30 days would apply (`platform/terraform/modules/providers/keycloak/app-realm/main.tf:15-50`). The number is a judgement: I take 400 days, because a student who opens the app each September can pass 365.

**K11. What is the length limit of a calendar name?**
R06 section 2.2 asks for identical limits, "calendar name 120". **The shared limit is 100** (`server/src/modules/calendar/helpers/calendar-name.ts:8`, `web/src/modules/calendar/data/calendarSchemas.ts:12`). The web store still cuts at 120 (`web/src/modules/calendar/store/workspaceReducers.ts:97,125,206`), so the web can hold a name the server refuses.

**K12. PostgreSQL 14 or 18?**
R04 section 10 flags the conflict. R02 and R08 say 14. The platform documents favour 14 for `db-postgresql-fra1` (`terraform/envs/infra/tasks-database.tf:1-19`) and name a separate cluster, `db-postgresql18-fra1`. One Keycloak runbook calls the managed cluster "18". **The live version is unverifiable from here.** Nobody raised the obvious option: move TimeCalendar to the existing version 18 cluster before it holds personal data.

**K13. Can a client rely on a per-device counter?**
R02 section 5.1 uses `last_mutation` per device. R01 trap 3 and R06 I2 use a random id per change or batch. R04 section 4.4 uses none.
**The counter breaks for cloned phones.** The app's data is in OS backups on purpose, so two phones can share one device id and one counter. One phone's changes would be skipped as already seen. R04's no-table approach depends on its timestamp rule. With server order, a random id is required.

**K14. Does IndexedDB protect web data from Safari?**
R03 H9 and M6 propose IndexedDB, mainly against old tabs. **It does not help with Safari's 7-day deletion**, which covers all script-written storage, IndexedDB included ([WebKit](https://webkit.org/tracking-prevention/)). Only the server copy does.

**K15. Is Keycloak 26.8.4 the right target?**
R05 R2: yes. **Correct.** The deployed image is 26.8.2. Version 26.8.4 came out on 2026-12-21 with 15 Keycloak security fixes ([release](https://www.keycloak.org/2026/12/keycloak-2684-released)). The CVE that R05 names is not in that list; a third-party article places its fix in 26.8.3.

### 1.3 Judgement calls, with my ruling

| # | Subject | Who says what | Ruling and reason |
| --- | --- | --- | --- |
| J1 | Unit of merge | Field: R01 R1, R02 rec 6, R06 I2. Record: R04 rec 7, R09 rec 5. Record for personal events only: R03 M3 | **Field.** R03's concern is real, and R01 and R06 answer it: start and end are one field. The form must send only what changed. |
| J2 | Who orders changes | Server arrival: R01 R1, R02, R06 I3. Corrected device time: R04 section 4.4. Latest stamp: R03 section 1, R07 5.6 | **Server arrival.** Accepted loss: an old offline edit that arrives late wins. No text may then say "les plus récents". |
| J3 | Delete against edit | Delete wins: R01 R7, R02, R06 C3. Later edit revives: R03 Q7, R04 section 4.4. S03 leans to edit | **Delete wins.** R02's model shows revival leaves partial records. The 30-day copy covers regret. |
| J4 | Life of tombstones | Account life: R01 R12, R06 C13. 180 days: R02 Q2, R04 Q7, R08 2.4 | **Account life.** An empty marker is about 100 bytes. It removes the "away too long" case and unties R08's link between session length and tombstones. |
| J5 | Content of deleted items | Erased at once: R01 R12, R04, R08 2.4. Kept 30 days: R06 E6, R07 Q8 | **30 days, then blank.** The shared cluster can only be restored as a whole, so this is the one practical repair for one student. Say it in the policy. Account deletion erases at once. |
| J6 | A missing record in a full pull | Delete it locally: R01 3.4, R02, R04 4.5. Never: R06 I1, R08 6.2 | **Never.** It follows from J4: the pull carries every tombstone, so absence means nothing. |
| J7 | Same field set on both sides at first sign-in | Account wins: R01 R9, R02 Q3, R06. Latest wins: R03 section 1, R07 5.6 | **Account wins.** Rewrite R07 5.6: "les réglages de votre compte sont gardés". |
| J8 | Natural keys (hidden, exam, subject) | Reset, never deleted: R01 R8, R06 2.1. Create may revive: R02 section 8. Null payload: R04 | **Reset.** One rule fewer. |
| J9 | Undo, and restore by support | Same id with a restore flag: R01 example G. New id: R06 C18. Support restores within 30 days: R06 E6, R07 Q8 | **New id for the Undo of a task. Same id for a restore by support.** R06 makes tombstones final and also promises restores, without saying how. Tasks point to the event's id, so an event restored under a new id loses its tasks. The server must be able to revive an id, and clients must accept a live record after its tombstone. |
| J10 | Sign-out with "keep" | "As if no account ever existed": R05 8.8. A `kept` state: R06 section 3 | **Kept state.** Without the confirmed revisions, signing in again is a first merge, and cleared values come back (1.1). |
| J11 | Question at first sign-in | Ask when both sides hold data: R07 R6. Not on a phone: R06 A9, Q5. Never: R01 R9, R09 | **Ask when both hold data, with calendar names.** The person already chose to sign in, so it is no nudge. It is the only guard for a shared tablet (3.1). |
| J12 | Web sign-out | Always remove: R06 Q6. Keep or remove: R07 Q11, S02 | **Always remove**, after sending. The owner's rule is about phones. |
| J13 | Web editing while signed in | Online only: R06 rec 11. Offline queue: R01, R02 Q5, R03 H9 | **Online only.** Safari's rule and the silent quota fallback of the current store make a queue the weakest copy of all. R07 5.12 describes unsent web changes and must be rewritten. |
| J14 | Order of account deletion | Our data, then Keycloak by a job: R04 section 8. Keycloak first, then commit: R05 9.2, R08 2.5 | **R04's order.** An outage must not block a legal deletion. The Apple token is the exception: revoke it before the Keycloak user goes (R05 9.3). |
| J15 | Recent sign-in to delete | Under 5 minutes: R04 section 8. None: R05 9.2, R07 5.11 | **None, with a typed or two-step confirmation.** The owner asked for one click. The phone keeps its copy. |
| J16 | Email in our database | None: R04. Nullable: R05 | **None.** Read it from the token for display. Support looks up the subject in Keycloak. The two-year warning mail reads it there too. |
| J17 | Limits | R01: 10,000 records, 1 MB. R04: 5,000, 16 kB each, 512 kB. R06: per type, 100 changes. R08: 5,000, 2 MB total, notes 5,000 characters, 256 KB body | **R04's counts with a 1 MB body and 64 kB per item**, see 3.2. |
| J18 | Task order | Fractional: R01, R02, R03, R06. Integer: R04 Q10 | **Fractional.** The integer makes one drag touch every row. |
| J19 | Key of a title hidden by name | Exact feed title: R01, R06. Normalised: R03 Q5 | **Normalised, same function as subjects**, with the raw title kept beside it for display. It must change in the filter of both clients at once. |
| J20 | Is the feed address stored with the account? | Yes: R03 H5, R06 D1. Hash only: R04. "Do not copy the token or the URL into account tables": R08 4.6 | **R08.** If linked calendars are never purged, the address on the calendar row is enough. |
| J21 | Removing a calendar while signed out | No server delete: R03 Q2. As today: R04 6.2. Explicit second action: R09 | **Delayed delete on the server**, as in K3. |
| J22 | One endpoint or two | One: R01, R04. Two: R02 | **One.** |
| J23 | Sign-in methods at launch | Three: R05 R17, R07. Email first, then both: R08 R17. One only: R09 rec 4 | **Owner decision.** Adding a method later is easy and removing one is not. That supports R08's order. |

Smaller mismatches, with my pick: activity "last read" synced (R06) or not (R01, R03, R04, R07, R09): not in the first release. Refresh token reuse of 2 (R05), 1 (R08): 2, after R05's test. Web session in a server cookie (R05) or `sessionStorage` (R08): cookie. Expired session shown only in Settings (R07 Q4) or more visibly to signed-in students (S01 C5): owner decision. "New account created" message only when empty (R07 5.10) or always (S01 C2): always. Export at beta (R08 2.6) or later (R07 Q9): later, by hand on request. Unused accounts: 24 months everywhere except R04, which postpones; record the last use from day one.

---

## 2. Load-bearing claims

Each of these would change the plan if false. All checks are mine.

| # | Claim | Status | Evidence |
| --- | --- | --- | --- |
| L1 | Each import creates a new token, with no check on the address | **Verified** | `server/src/modules/calendar-sync/services/calendar-sync.service.ts:66-91` |
| L2 | Clients never see the feed address, so only the server can find duplicates | **Verified** | `server/src/modules/calendar/models/dto/calendar-for-public.dto.ts:4-12` |
| L3 | Holding a token is enough to erase or rename a calendar | **Verified in code, not live** | `calendar-v1.controller.ts:60-83`. Production has rename only (K3) |
| L4 | A calendar missing from the answer empties its events, or blocks sync when it is the only one | **Verified** | `sync.ts:94-95`, `sync/repository.ts:58-76` |
| L5 | Hidden classes and exam marks are single blobs that two devices would overwrite | **Verified** | `mobile/src/storage/index.ts:47-48`, `hidden-events/data/store.ts` |
| L6 | Tasks, hidden classes and exam marks depend on an event id that is stable | **Partly wrong** | K1. Also depends on our own parser (3.1) |
| L7 | Keycloak signs a phone out after 30 unused days unless the realm changes | **Verified** | Keycloak guide, `app-realm/main.tf:15-50` |
| L8 | Signing in needs a store release, not an over-the-air update | **Verified** | Fingerprint policy (`mobile/app.config.ts:189`). `expo-secure-store` is not installed |
| L9 | One unknown field rejects a whole request today | **Verified** | `server/src/config/configure-main-app.ts:24-30` |
| L10 | Our token check accepts any token from the realm | **Verified** | `nest-shared/src/auth/strategies/jwt.strategy.ts` checks issuer and expiry. `audience` is optional |
| L11 | Google sign-in on iOS forces an equivalent private login. Deletion must start in the app | **Verified** | [App Review Guidelines](https://developer.apple.com/app-store/review/guidelines/) 4.8 and 5.1.1(v) |
| L12 | Google Play also requires a deletion link on the web | **Verified** | [Play help](https://support.google.com/googleplay/android-developer/answer/13327111) |
| L13 | Safari may delete everything the web app stores after 7 days without a visit | **Verified** | [WebKit](https://webkit.org/tracking-prevention/). Home screen apps are exempt |
| L14 | A token in secure storage survives an uninstall on iOS and never moves to a new phone if set so | **Verified** | [Expo SecureStore](https://docs.expo.dev/versions/latest/sdk/securestore/). Not guaranteed by Apple |
| L15 | Same-system phone replacement is already covered by OS backup | **Verified in configuration, not on a device** | `with-android-backup.js:24-38`, `app.config.ts:205-216`. Nightly at best, so the last day may be missing |
| L16 | Nobody asked for sync | **Wrong** | K8 |
| L17 | Only an account covers iPhone to Android | **Wrong** | K9 |
| L18 | The purge and hard delete already hurt users | **Wrong for production** | K3 |
| L19 | Imported items have UUIDs | **Wrong** | K5 |
| L20 | Phone and web use the same exam rules | **Wrong**, as R03 4.5 says | The web file claims to mirror mobile "verbatim" (`web/src/modules/calendar/business/examDetection.ts:3`). It lacks the jury, khôlle and épreuve rules |
| L21 | An API pod rides out a Keycloak outage because it caches the signing keys (R08 line 520, marked as an inference) | **Half wrong** | The cache is in memory. A pod restarted during the outage has no key and answers 401 (`jwt.strategy.ts`, `cache: true, jwksRequestsPerMinute: 5`) |
| L22 | The shared database runs PostgreSQL 14 | **Unverifiable here** | K12 |
| L23 | Slots, prices and limits of PowerSync, Zero and others (R02) | **Not rechecked** | The build decision also rests on the shared cluster and the existing local stores, which I did verify |
| L24 | A plain sequence cursor can skip rows | **Accepted** | R01, R02 and R04 each tested it on their own. I did not repeat it |

---

## 3. Edge cases R06 does not cover

R06 has 92 cases. Where another report touches a case, I say so. Verdicts: **cover** in the first release, **accept** and document, or **out** of scope.

### 3.1 As a student, over a year

| # | Case | Expected behaviour | Verdict and why |
| --- | --- | --- | --- |
| X1 | **Our own parser changes the keys.** Generated event ids use the parsed title and start time (`generate-uid-pipe.ts:6-20`, first in `pipes.ts:5-7`). School rules then rewrite titles (for example `esiee-strategy.ts:13-16`, whose first rule replaces a course code with its name), and the title is the key of subject styles. Any fix to parsing or time zones moves tasks and styles off their classes for a whole school. | Nothing moves without a decision | **Cover.** Fixture tests that freeze ids and titles per school. Today the damage is one phone; with accounts it is every device and the cloud copy. |
| X2 | **Group change in October.** The student adds TD5 and removes TD2. The feed is fine, the student's own act orphans the tasks. | The confirmation says how many tasks will lose their class. They stay reachable. | **Cover** with R03's list of tasks without a class (section 9.5). Without the count, "remove" silently hides homework on every device. |
| X3 | **The school changes its planning software.** Address, ids and many titles change on the same day. | Old data stays. Styles follow when the title is the same. Tasks appear in the list from X2. | **Accept.** Automatic matching across two systems is guesswork. R03's fingerprint helps when title and time match. |
| X4 | **A personal key inside the feed address is renewed.** Same timetable, new address, so duplicate detection fails. | The student replaces the address and keeps the calendar | **Cover later**, with "replace the link" (R06 D5). Until then: two entries, one to remove. |
| X5 | **Repeating a year, or the same subject next September.** Colours return, and so do last year's note and "not an exam" rule for "Anglais". R06 D6 covers hidden names only. | Colours are welcome, stale notes are visible and editable | **Accept.** Sync makes them last longer than the phone. A "start a new year" reset is a later feature. |
| X6 | **Two schools or a second degree.** "Anglais" in both shares one style, one note, one hide rule and one exam rule, because keys are global. | Same as on one phone today | **Accept**, but reserve an optional scope in the key now (section 6). |
| X7 | **Shared family tablet** (S01 3.6, a simulated story on a real code path). A brother signs in and joins everything. His sister's timetable enters his account. He removes it on his phone, and it leaves the tablet too. | He sees her calendar's name before joining, and can choose not to | **Cover** with J11 and names in the question. Also a legal point: she may be under 15. |
| X8 | **Two siblings use one account** to save time. | Everything mixes | **Out.** One line of help: one account per person. |
| X9 | **Remove from this phone, then reinstall.** Android restores the last nightly backup at install, so the removed data may return, signed out. | Removed data stays removed | **Accept.** The next nightly backup replaces it. Clear the stored session at the same time, and say it in support. |
| X10 | **The phone keeps working for two years with a dead session.** The student edits every day, signed out without knowing. The account looks unused and is erased after 24 months. | The phone loses nothing. The warning mail arrives first | **Accept**, because R06 I1 protects the phone. It is a second reason to show the paused state clearly. |
| X11 | **Someone else types a wrong password five times.** The realm locks that sign-in for 1 to 15 minutes (`app-realm/main.tf`). | Signed-in phones keep syncing | **Accept.** I did not check whether a lock also blocks token refresh: test it in the auth spike. |
| X12 | **The account email changes.** The subject stays, so data is safe, but a stored copy of the address would be wrong and the warning mail would go to the old one. | The new address shows at once | **Prevent by design**: never store it (J16). |
| X13 | **Public computer after sign-out** (S02 hints at it; R05 ends old browser sessions on phones only). TimeCalendar is signed out, but the browser still has the Keycloak and Google sessions. The next person clicks "Sign in" and enters the same account. | The next person must identify | **Cover.** Web sign-out also ends the Keycloak session. Tell the student that Google stays signed in. |

Checked and already covered, or no new case: graduation and a closed school address (R05, R06 B9), Erasmus time zones (R06 F10), daylight saving change (personal events are fixed instants and never repeat), summer (K10), six months without calendars, lost phone (R06 B13), first week of September (R06 E10).

### 3.2 As an engineer

| # | Case | Expected behaviour | Verdict and why |
| --- | --- | --- | --- |
| Y1 | **Text Postgres refuses.** I tried it: JSON columns reject a NUL character and half an emoji. Cutting text by length can create the half: `"😀".slice(0,1)` gives one. | The change is cleaned or set aside alone | **Cover.** R06 E4 assumes validation catches it. A database error would fail the whole transaction, again at every retry. |
| Y2 | **Two spellings of one accent.** "Contrôle" composed and decomposed are different strings in Postgres and in the hide-by-name filter. Subject keys are normalised, hidden names are not. | One key per title | **Cover** with J19. Changing keys later means migrating every account. |
| Y3 | **Texts longer than the new limits.** I found no length limit for tasks and personal events on the phone. The import allows 256 KB per text (`mobile/src/features/legacy-migration/data/types.ts:141`). R08's request limit is 256 KB for the whole body. | The item stays on the phone, marked "too long to sync". Nothing is cut | **Cover.** Then add the limits to the forms, before sync. |
| Y4 | **Batches counted in items.** 200 long notes exceed any body limit, and the same batch is retried for ever. | Batches stop at a byte size. On "too large", split in two | **Cover.** R06 A10 limits the count and total, and does not define the retry. |
| Y5 | **The "deleted" flag from Flutter.** `deleted_at` is imported as is and ignored by every screen (`event-checklists/data/repository.ts:22`, `legacy-migration/data/normalize.ts:139`). A sync layer that reads it as a tombstone deletes tasks the student sees today. | Those tasks stay | **Cover.** Drop the column before sync, or never read it. |
| Y6 | **Padded ids.** Old rows may hold ids with spaces, and only some reads trim them (`event-checklists/data/owner-uid.ts`). R06 trims task owners, not personal event ids. The web compares exactly. | One clean id everywhere | **Cover.** Trim both sides once, in the migration that adds sync columns. |
| Y7 | **A pod restarts while Keycloak is down.** Valid sessions get 401 (L21). | Sync pauses and the student stays signed in | **Cover.** A 401 from our API means "refresh, then wait". Only Keycloak's own refusal ends a session. Better: the API answers 503 when it cannot load keys. |
| Y8 | **Realm keys are rotated.** Phones that sleep for months hold tokens signed with the old key. Removing it signs them all out. | Nobody notices | **Cover in the runbook**: old keys stay passive for longer than the longest session. Keycloak's guide says rotation also applies to offline tokens. |
| Y9 | **Made-up key ids.** Each unknown key id costs one of 5 key downloads a minute. During a rotation, junk tokens could use them up. | Real tokens still work | **Accept.** Watch the rate of 401 answers during a rotation. |
| Y10 | **The keychain cannot be read.** iOS can start the app for a notification before the first unlock (`mobile/app.config.ts:226`). A read error looks like "no session". | Wait and try later | **Cover.** Three answers: token, no token, cannot tell. Only the second means signed out. |
| Y11 | **The token does not fit.** Expo warns that some iOS versions refused values above about 2,048 bytes. | Sign-in fails with a clear message, not a lost session at the next refresh | **Cover in the spike**: measure a real Keycloak token. Store only the refresh token. |
| Y12 | **Damaged local database.** SQLite cannot open the file and the app starts empty while the keychain still holds a session. R08's rule clears that session on a new database. | The student signs in again and gets everything back | **Accept.** Safe because the sync state lives in the same file (R06 I4). |
| Y13 | **Two copies of the app on one Android phone** (work profile, "dual apps"). | Two ordinary devices | **Prevent by design** with random ids (K13). |
| Y14 | **The web request fails for all calendars at 13.** The limit is checked on the whole request (`calendarSchemas.ts:39`), so one calendar too many refreshes none. | All calendars refresh | **Cover.** R06 A13 covers the limit, not this failure. |
| Y15 | **Merging duplicates erases activity.** Local activity is pruned to held calendar ids (`activity/data/repository.ts:159,206`), so a changed id drops its history. | History returns from the server for the surviving calendar | **Accept.** |

---

## 4. Missing features and options

Value and cost are INFER. "Permanent cost" means upkeep after the build.

### 4.1 Standalone improvements that shrink the problem

| Rank | Idea | Student value | Permanent cost | Verdict |
| --- | --- | --- | --- | --- |
| 1 | **Refresh calendars when the app returns to the front.** Today a return refreshes only after a failed attempt (`mobile/src/features/calendar/data/sync/startup.ts:20-29`; R03 2.3 saw it and did not recommend a change). A phone left open shows yesterday's timetable. | High, for everyone. Refresh trouble is the top review theme (R07, R09) | Very low | **Enter, first.** Account sync needs the same trigger |
| 2 | **A status per calendar**: works, not found, school unreachable (R03 Q3, R06 D3) | High | Low | **Enter, before sync** |
| 3 | **Tasks without a class**, in one list (R03 9.5) | High for the few affected | Low | **Enter, before sync** |
| 4 | **Delayed delete** on the server (K3) | Invisible until it saves someone | Low | **Enter, before #706 reaches production** |
| 5 | **Shared rules package** for titles and exams (R03 H7) | Medium | Lowers cost | **Enter.** Otherwise the web and phone disagree, and sync gets the blame |
| 6 | **OS transfer between iPhone and Android** (R09 A) | Medium, rare | Low, needs real devices | **Its own ticket, outside this project** |
| 7 | **Copy my calendars to another device by QR**, no account (R09 B) | Medium | Low, needs a short-lived code | **Defer.** Good fallback if the account is cut. Not both at once |

### 4.2 Things an account makes possible that nobody ranked

| Rank | Idea | Student value | Permanent cost | Verdict |
| --- | --- | --- | --- | --- |
| 1 | **No alert for a hidden class** (section 5) | High for anyone who hides an option they do not take | Medium: the server must read hidden keys | **Decide now, build later.** It changes the rule that the server never reads content (R04 section 3) |
| 2 | **Alerts with the student's own subject names** | Medium | Medium, same condition. R08 R8 forbids personal text in pushes | **Refuse** |
| 3 | **Sign out all devices**, one button | Medium, rare and urgent | Low if Keycloak ends the sessions | **Enter.** R06 B13 relies on it, R07 puts it later |
| 4 | **A calendar hidden on this device only** (S01 C-gap) | Medium: work PC, communal screen | Low: one local switch | **Defer** until beta students ask |
| 5 | **Recently deleted** screen on top of the 30-day copy | Medium | Low | **Defer**, support restores by hand first |
| 6 | **Archive a past year** in one action | Medium, each September | Medium | **Defer** to its own project |
| 7 | **Personal events as a private feed** for Google or Apple Calendar | Medium for a few | High: a secret public link per student, and leaks | **Refuse** |
| 8 | **Reminders sent by the server** | Low, the phone already does it | High: stops working offline, reads content | **Refuse** |
| 9 | **University login** (CAS, ENT) | Low | Very high. R07 already says no | **Refuse** |
| 10 | **Passkeys** | Low at first | Low in Keycloak | **Defer** |

---

## 5. Existing features nobody examined closely

| Feature | What I found | What to do |
| --- | --- | --- |
| **Class alerts** | OBSERVED: the server filters alerts by days ahead only (`notification-drain.service.ts:45-51`) and writes the school's title (`fcm-push-builder.ts:33`). A class the student hid, or renamed, still alerts under its school name. No report lists it. | Decide in the design. Without the account, the phone could send its hidden ids with the subscription, which is also personal data. Default: leave it, and list it as a known limit. |
| **Class alerts, two devices** | OBSERVED: the background refresh is off in production, so changes are found when some device asks. INFER: with one shared calendar, opening the tablet makes the phone ring, and one active device keeps the other's alerts alive. | Accept. It is better than today. Tell the beta testers. |
| **Reminders** | Planned from local data while the app runs. R01, R03 and R06 cover late catch-up. New: hiding a calendar on the laptop mutes the phone's reminders for it, once the app opens. | Accept. Say it where visibility is set. |
| **Widgets** | They follow the local database, and a failed read never wipes them. Covered by R03 section 7. | Nothing new. |
| **Activity** | See Y15. The unread position is server time, safe to sync later. | Accept. |
| **Weekly planning and tasks hub** | A task shows only if its event is known and visible on this device (`joinTasks`, `isVisibleOwner`). Tasks may arrive before the events they belong to, on a new device. | Load calendars and events before showing "0 tasks". Otherwise the first sign-in looks like a loss. |
| **Search** | Local, reads the same tables. Recent searches stay on the device. | Nothing new. |
| **Tablet layout** | Keeps no saved state (R03 2.9). An open detail pane may show an item another device just deleted. R06 C16 covers forms, not panes. | The pane closes to its empty state. I did not test the layout. |
| **Share** | Shares title, time and place as text (`event-details-actions.tsx:138-158`). Nothing goes to the server. | Nothing to do. |
| **Developer tools** | The screenshot seed wipes the database and writes rows directly, in development builds only (`screenshot-seed.ts:47-75`). R03 S2 warns about captured writes. | Refuse to run while signed in. |
| **Flutter migration** | Three traps: free-form ids (K5), padded ids (Y6), the ignored "deleted" flag (Y5). R06 A11 covers timing. | Fix all three in one local migration before sync. |
| **Support form** | OBSERVED: a message sends email and calendar ids to the feedback board (`contact/services/contact.service.ts:34-37`). R08 lists that board as a processor. | The deletion text must say that past support messages follow their own retention. |
| **Failure and migration reports** | OBSERVED: failed imports keep the raw address 90 days (R08 4.6), and migration reports keep calendar ids 180 days (`legacy-migration/data/report.ts:95`). Once a calendar is linked to an account, these become data about a known person. | Delete the rows of linked calendars during account erasure, or state the delay. |
| **Usage counts** | R04 section 9 notes that two devices of one account will count as one. | Mark the launch date on the chart, or the drop will look like lost users. |
| **Web pages and stores** | R07 section 7 lists every promise that becomes false. | Nothing new. |
| **Web print and assistant** | Print renders what is on screen. The assistant keeps only school choices locally. | Hidden classes must be hidden in print too, once the web has them. |

---

## 6. Decisions to settle before the first real user

| # | Decision | Why it cannot change cheaply | My default |
| --- | --- | --- | --- |
| Z1 | Login address and realm | The address is part of every user key and every released app | `sso.timecalendar.app`, own realm (R05 R5) |
| Z2 | Key of synced data | Every row depends on it | An internal account id, mapped from issuer and subject (R09 section 4) |
| Z3 | Which sign-in methods exist | Removing one locks people out | Start with the fewest the owner accepts (J23) |
| Z4 | Apple team and services id | Apple user ids are tied to the team | Confirm the team that will own the app long term |
| Z5 | Calendar identity | Merges and re-creation change the server id | Own subscription id plus a replaceable server id (K2) |
| Z6 | Format of natural keys | Two forms of one title become two records for ever | NFC, trimmed, spaces collapsed, lower case; raw text beside it; optional scope, empty today (X6) |
| Z7 | Allowed ids | Too strict loses imported items | Trimmed text up to 512 bytes (K5) |
| Z8 | Stability of our parsed titles and ids | They become keys of cloud data | Fixture tests; a change is a data migration (X1) |
| Z9 | Conflict rule and what the client sends | Old apps keep their rule for years | Changed fields only, server order, no device time used for merging |
| Z10 | Cleared, never set, deleted, revived | Old apps cannot learn a new state later | Explicit null with a revision (1.1). A newer live record replaces a tombstone (J9) |
| Z11 | Epoch, restore point, confirmed revision per record | Needed on the day of the accident, by apps already installed | All three in the first protocol version |
| Z12 | Answers "paused", "app too old", "account deleted", "try later" | The first client must understand them | Four distinct codes, plus random delay on retry |
| Z13 | Unknown kinds and fields | An old app could destroy new data | Keep, never rewrite (R06 I9) |
| Z14 | Meaning of "remove calendar" and "delete calendar" | Installed apps repeat the call | Remove means everywhere in the account. Delete is delayed 30 days (K3) |
| Z15 | Published retention periods | A promise in the policy | Deleted items 30 days, unused accounts 24 months, backups as the provider keeps them |

These can wait: device list, trash screen, export, passkeys, preferences, activity position, extra languages of the login page.

---

## Observed, inferred, not checked

**Observed.** All code cited above. SQL behaviour on a throwaway PostgreSQL 14.25. The merge model, a short script on invented data. The public App Store review feed. The vendor pages linked above.

**Inferred.** Value and cost in section 4. How likely each case is. That opening one device makes the other ring.

**Not checked.**

- Any live system: database version, realm settings, number of feeds with random ids, support inbox.
- Real devices: OS backup, keychain before unlock, cross-platform transfer.
- Vendor claims in R02, and the sources behind the simulated interviews.
- The tablet panes, alert settings screens and export guides beyond a quick read.
- Whether a Keycloak lock blocks token refresh.

## Appendix: the merge model

Decision for one record that exists on both sides. `l` is the local record, `s` the server's, `l.rev` the last revision the account confirmed for it (0 means never). I ran both versions on the three situations of section 1.1.

```js
if (l.dirty) keepLocalAndSend()
// R06 section 2.3, step 4
else if (s.value === null && l.value !== null) keepLocalAndSend() // brings back cleared values
else takeServer()                                                 // loses edits after a restore

if (l.dirty) keepLocalAndSend()
// Revision-aware
else if (l.rev === 0 && s.value === null) keepLocalAndSend()            // true first merge
else if (epochChanged && l.rev > restoredRev) keepLocalAndSend()        // lost by the restore
else takeServer()
```

## What would change my mind

- **Random ids are common.** If more than a few percent of calendars have them, tasks need matching by title and time before sync, not after.
- **Real accounts pass 5,000 records.** Then permanent tombstones and full pulls need another look.
- **The owner wants alerts to respect hidden classes at launch.** Then the server must read some content, and R04's generic table is no longer blind.
- **The owner accepts one sign-in method.** Then most of the Apple work disappears.
- **#706 reaches production before the delayed delete is ready.** Then the guard in R08 4.2 becomes urgent, as R08 says.

## Open questions

| # | Question | My default |
| --- | --- | --- |
| 1 | Can the delayed delete go in before #706 is promoted? | Yes. Hold the promotion for it if it is a matter of days |
| 2 | Should a hidden class still send an alert? | Leave it for the first release, and write it down |
| 3 | Does the sign-in question appear on a phone when both sides hold data? | Yes, with calendar names |
| 4 | Is 30 days of recoverable deleted content acceptable in the policy? | Yes |
| 5 | Can TimeCalendar move to the version 18 cluster first? | Yes, if that cluster has room. Ask the owner |
| 6 | Session length: 365 or 400 days? | 400 |
| 7 | Which sign-in methods at launch? | Email and password for the beta, then Google and Apple together |
| 8 | Is "sign out all devices" in the first release? | Yes, as one button without a device list |
