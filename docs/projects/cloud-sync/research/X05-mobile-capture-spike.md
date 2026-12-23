# X05. Mobile capture spike: adding a sync queue to the real Expo app

Date: 2026-12-23. Code: `02f4ed27`. Paths are relative to the repository root; `mobile/src` is written `src` in tables.
Prototype: two complete patches in [X05-mobile-capture-spike/](X05-mobile-capture-spike/README.md). All external pages were checked on 2026-12-23.
Labels: **OBSERVED** (ran it or read the code), **INFER** (reasoned from that), **NOT CHECKED**.

## Summary

1. Capture is not invasive. The full local half of sync (capture, queue, pull, account connect, hidden events as rows) took **+843 -66 production lines and +1,018 -48 test lines** for three record kinds: personal events, checklist items and hidden events. There is no network code in that number.
2. **Recommendation: SQLite triggers generated from one entity map, installed at every launch.** This changes R03's advice (capture inside repositories). I built both, and both pass the same behaviour specs.
3. Triggers won for one reason R03 did not weigh: production uses OTA rollback. A rolled back bundle knows nothing about sync, but persistent triggers still record its edits. Repository capture silently loses them.
4. The queue stores **names of changed fields, never values**. Forty keystrokes leave one entry, a delete is one entry, and no table needs a deleted flag. Domain tables do not change at all.
5. While no account is connected, nothing is recorded and the cost is not measurable. Signing in later queues 6,300 records in 3 to 18 ms (Node on a PC, not a phone).
6. A page of 200 server records caused **2 renders, 0 half-applied frames, 1 widget publish and 1 reminder update** when applied in one synchronous transaction. The same page applied record by record caused about 185 to 190 renders.
7. Hidden events should not move to `useLiveQuery`: it is empty on the first frame, so hidden events would flash. A small synchronous store over the rows fixes it.
8. If the database is newer than the code, Drizzle's migrator does nothing and says nothing. New columns and tables are safe after a rollback, renames and drops are not.
9. **Persistent triggers have one real danger**, which I reproduced: an older bundle that resets its database queues a delete for every record. The runner needs an environment check and a brake on mass deletes.
10. No background task is needed. Launch, foreground, reconnect, a pause after an edit and pull to refresh already have hooks in the app.

## Recommendations, ranked by confidence

| # | Recommendation | Confidence |
| --- | --- | --- |
| 1 | Keep a **dirty set** (`kind, record, field`), not an outbox of values or a flag on each row. Read current values when sending. | Very high |
| 2 | Apply each page and its cursor in **one synchronous transaction**, and skip rows that already match. | Very high |
| 3 | Move hidden events and exam choices to rows with a backfill that **saves the source text**, not a "done" flag. | Very high |
| 4 | Sync migrations are **additive only**, with an increasing `when`. The old MMKV blob is never written again and never deleted. | Very high |
| 5 | Replace a queue entry with delete plus insert, so its id grows. Acknowledge by id. | High |
| 6 | Capture with **generated persistent triggers**, dropped before pending migrations and checked at each launch. | High |
| 7 | Add the frozen request batch from R01 before any network code. The prototype does not have it. | High |
| 8 | Add an environment and install check, plus a **mass delete brake**, before the first send. | High |
| 9 | One serial sync runner that reuses `src/api/query-managers.ts`. No background task. | High |
| 10 | Ship the hidden events and exam moves first, in a release without accounts. | Medium |

If the owner prefers explicit code over triggers, [capture-repositories.patch](X05-mobile-capture-spike/capture-repositories.patch) is a sound second choice. The rest of the design stays the same.

## 1. Every write path (OBSERVED, read in the code)

"R03" says whether section 6.2 of R03 covered it.

### SQLite

| Data | Writer | Called from | R03 |
| --- | --- | --- | --- |
| Calendars | `src/features/calendar-sources/data/user-calendars/repository.ts:44` upsert | `add-calendar.ts:108`, `add-from-token.ts:24` | yes |
| | `:55` remove (also deletes the calendar's events) | `actions.ts` | yes |
| | `:64` setVisible | `calendar-sources/ui/visibility-controller.ts:132`, **`src/components/workspace/adaptive-workspace-shell.tsx:153`** (tablet sidebar) | sidebar **missed** |
| | `:80` updateName | `rename.ts:67` | yes |
| | `:88` updateNames, bulk, from the server | `src/features/calendar/data/sync/sync.ts` | yes, as an exception |
| Personal events | `src/features/personal-events/data/repository.ts:53` upsert | `form/hooks.ts:32,49` and undo after delete | yes |
| | `:74-78` re-keys a padded id **and writes `checklist_items`** | inside upsert | checklist write **missed** |
| | `:95-105` remove **and deletes `checklist_items`** | four delete surfaces | checklist write **missed** |
| Checklists | `src/features/event-checklists/data/repository.ts:37` add, `:43` setContent (each keystroke), `:51` setChecked, `:67` reorder, `:81` remove | event details, tasks hub (`tasks-hub/data/hooks.ts:268-292`), home | yes |
| Subject styles | `src/features/subject-customization/data/repository.ts:25` upsert, `:45` delete, `:56` resetAll, `:64` save | `hooks.ts:152-156` | yes |

### MMKV

| Data | Writer | R03 |
| --- | --- | --- |
| Hidden events | `src/features/hidden-events/data/store.ts:23`, the whole blob on each change; functions at `:35,44,53,62`. The hidden events screen writes once per entry in a loop (`hidden-events-screen.tsx:118-119,132-133`). | yes |
| Exam choices | `src/features/calendar/data/exam-overrides-store.ts:23`, the whole blob; `:66` restores a whole snapshot, used by undo in the tasks hub (`tasks-hub-screen.tsx:202-203`) | yes |

### Writes that bypass the repositories

| Writer | What it does | R03 |
| --- | --- | --- |
| `src/db/legacy-migration.ts:195-198` | Raw `INSERT` into three tables (Flutter import) | yes |
| `src/features/legacy-migration/data/preferences.ts:77-81` | Writes both blobs, with an edit fingerprint | yes |
| `src/db/reset.ts:34-51` | Empties every table | yes |
| `src/features/developer/data/screenshot-seed.ts:54-79,99-101` | Reset, inserts, **and direct removal of the hidden and exam keys** | MMKV removal **missed** |
| `src/storage/index.ts:169-184` | Clears both blobs on environment reset | yes |

**Correction to R03 6.1.** "Four SQLite repositories, one place each" is not exact. Checklist items have two owners, and the second one writes from inside personal events. With repository capture, a developer who edits the personal events repository must remember to report checklist changes too.

## 2. Capture techniques compared

| | Verdict | Edits to existing code | How it fails |
| --- | --- | --- | --- |
| **C. Generated triggers + dirty set** | **Recommended** | 0 repository functions | Fails open: captures too much if a non-user write forgets the guard. A broken trigger breaks the save. |
| **A. Dirty set written by repositories** | Good second choice | 8 functions for 3 kinds, about 17 for all | Fails closed: a forgotten call means an edit is never sent, with no sign of it. |
| **B. Flag and deleted marker per row** | No | Every table, and about 26 live queries need "not deleted" | One missed filter shows deleted data. The flag does not say which field changed. |
| **D. Session extension** | No | none | Changes live in memory and are lost on restart. |
| **E. Diff against a shadow copy** | No, except as a test tool | none | Cannot tell a delete from lost data. |

### Evidence

- **D (OBSERVED).** A row written before the session is attached is not in the changeset. After a restart the changeset was 0 bytes, while the unsent row was still in the table. The Expo API creates, inverts and applies changesets but gives JavaScript no way to read what is inside. R03's inferred claim about memory is confirmed.
- **E (OBSERVED).** Comparing 6,300 rows took 4.3 ms, so speed is not the problem. After a local wipe it reported **6,300 deletes**. That breaks R06 invariant I1, "only a person's delete deletes".
- **Trigger cost (OBSERVED, Node).** One edit: 14.2 microseconds with no trigger, 11.4 with a trigger while signed out, 13.3 while signed in. The difference is noise.
- **Change listener (official docs).** Expo reports the database, table and row id only. SQLite's own hook does not fire for `WITHOUT ROWID` tables, for a full-table delete done by the truncate optimisation, or for rows removed by `REPLACE` (https://www.sqlite.org/c3ref/update_hook.html). It suits "something changed, sync soon", not capture.
- **Drizzle** has no trigger support in its schema, only hand-written custom migrations (https://orm.drizzle.team/docs/drizzle-kit-generate).
- **Precedent for triggers.** PowerSync uses them on raw tables (https://docs.powersync.com/client-sdks/advanced/raw-tables). Point-Free's SQLiteData uses generated triggers with a guard while synchronising (https://raw.githubusercontent.com/pointfreeco/sqlite-data/main/Sources/SQLiteData/CloudKit/Internal/Triggers.swift). Theirs are temporary; ours are persistent on purpose, for rollback.

### How it works

One map names tables, columns and ids. Everything else is generated from it:

```ts
personal_event: {
  table: "personal_events",
  recordId: trimmed("uid"),
  fields: {
    title: ["title"],
    color: ["color"],
    time: ["starts_at", "ends_at"], // one field: they only make sense together
    location: ["location"],
    description: ["description"],
  },
},
```

The generated update trigger, shortened to one field:

```sql
CREATE TRIGGER sync_capture_personal_events_update AFTER UPDATE ON personal_events
WHEN (SELECT capture FROM sync_state WHERE id = 1) = 1 BEGIN
  DELETE FROM sync_unsent WHERE kind = 'personal_event' AND record_id = trim(NEW."uid", ...)
    AND field = 'title' AND (OLD."title" IS NOT NEW."title");
  INSERT INTO sync_unsent (kind, record_id, field)
    SELECT 'personal_event', trim(NEW."uid", ...), 'title' WHERE (OLD."title" IS NOT NEW."title");
END
```

And the launch step, the whole of the change in `src/db/migrate.ts`:

```ts
if (hasPendingMigrations(db, migrations)) dropSyncTriggers(db)
await migrate(db, migrations)
installSyncTriggers(db) // writes nothing when they already match
```

Three traps found while building it (all OBSERVED):

1. **`INSERT OR IGNORE` inside a trigger breaks the user's save.** The outer upsert's conflict rule replaces the one in the trigger, so a second edit throws `UNIQUE constraint failed`. SQLite documents this (https://www.sqlite.org/lang_createtrigger.html). Delete plus insert avoids it.
2. **A table rebuild drops the triggers, and `DROP COLUMN` fails while a trigger reads the column.** Drizzle generates rebuilds for many SQLite changes. That is why triggers are reinstalled at launch and not written once in a migration.
3. **The entry id must grow when a field is edited again.** Then "acknowledge what I sent" cannot remove an edit made while the request was in flight.

### Never signed in, late sign-in, change of account (OBSERVED in specs)

- **Never signed in.** `sync_state` has no row, so the trigger condition is false. Nothing is recorded. This respects "account optional forever".
- **Signs in with years of data.** One `INSERT ... SELECT` per kind marks every record as whole. 6,300 records took 3 to 18 ms. No history is needed, because current values are read when sending.
- **Changes account.** The old queue and cursor are cleared and everything is queued for the new account, in one transaction. Whether to ask first, and what to do with ties, is a product rule (R06) that the prototype does not decide.
- **Signs out.** The state row is removed first, then optionally the data. No deletes are queued.

### Correction to R03 on bypasses

R03 calls bypass flags "the strongest argument against triggers" and lists reset, import, demo seed and remote changes. In practice only **two** writes need a guard: applying a server page, and `updateNames`. The import normally runs before any account exists. Reset and the demo seed share one function, and one rule there is enough: delete `sync_state` first. Removing that rule makes a spec fail, as it should.

### The danger that remains (OBSERVED)

That rule lives in new code. The reset in `02f4ed27` does not know it. I ran its delete against a database with the new triggers and a connected account: 3 events gave **3 queued deletes**. So a rolled back bundle that resets the database would, after the next update, delete the account's data everywhere.

The exposure is small. The environment switch is closed in production builds (`mobile/src/features/developer/access/developer-access.ts:4` and `environment/data/switch.ts:35`). It is still the worst possible outcome, so the runner should:

- store the environment and an install marker in `sync_state`, and send nothing when they differ (R06 I6);
- stop when a queue holds an unusual share of deletes (for example more than 20 and more than half of the records), and pull everything again instead.

Rolled back edits also include server-driven names from `updateNames`, which old code would capture as user renames. The effect is one redundant write per renamed calendar (INFER).

## 3. Prototype: a table and a blob (OBSERVED)

Built for `personal_events` and `checklist_items` (tables today) and hidden events (blob today). Subject styles, calendars and exam choices are not built.

**Blob to rows.** Hidden events become rows in `event_rules(kind, scope, key, value)`. Showing an event again writes `shown` instead of deleting the row, as R01 R8 asks. The same table fits exam choices.

**A "done" marker is not enough (correction to R03 8.2).** After a rollback, the old bundle writes the blob again, and a flag would ignore that. The prototype stores the source text it last imported, in the same transaction as the rows. At the next launch it applies only the difference between the two texts. The result:

- the same blob changes nothing, so an event the student un-hid is not hidden again;
- edits made by an older bundle are merged;
- a corrupt or missing blob is read as "unknown", never as "nothing is hidden".

**Kill safety.** A spec aborts at each write and checks that nothing remains. I also sent a real `SIGKILL` to a process inside the open transaction on a file database: 3 rows were written before the kill, 0 rows and 0 markers were there after restart, and the next run completed the import.

**Order at launch.** Database migrations, environment gate, Flutter import, then the backfill, all before the first screen. A backfill error is reported and does not block the app.

### Specs run

`jest --runInBand` on my own spec files only, split into three processes.

| Variant | New capture and backfill specs | Edited suites (migrate, reset, store, hooks) | Reactive | Result |
| --- | --- | --- | --- | --- |
| Triggers | 28 | 21 | 3 | all pass |
| Repositories | 23 | 21 | 3 | all pass |

Lint and format are clean on the changed files. I also broke the trigger variant on purpose. Removing the guard while applying a page, the order in reset, the trigger drop before migrations, or the corrupt blob check each made at least one spec fail. Removing an early return in the backfill did not, because it only saves work.

## 4. Pull: applying a page of 200 records (OBSERVED)

The page had 150 personal events and 50 hidden rules. The spec mounts the real hooks for the screen, widgets, reminders and the calendar list that feeds notification registration.

| | One transaction | Same page again | Record by record |
| --- | --- | --- | --- |
| Change events from SQLite | 203 | 3 | 800 |
| Renders | **2** | **0** | about 185 to 190 |
| Frames showing a half-applied page | 0 | 0 | 1 |
| Widget publishes | 1 | 0 | 1 |
| Reminder updates | 1 | 0 | 1, once 2 |
| Re-reads of the calendar list | 0 | 0 | 0 |

Why it works:

- `useLiveQuery` already groups a burst of events with a zero delay timer, so one transaction means one re-read per query.
- Widgets and reminders already wait 750 ms and compare content before acting.
- Registration follows the calendar list, which this page does not touch. A page **with calendars** was not tested.
- Rows that already match are not written. This matters because every push is followed by a pull that returns the same records.

Rules in `applyPage`, all covered by specs: an unsent local field keeps its value, the other fields are taken; a server delete wins over an unsent edit; unknown kinds are ignored; the cursor is saved in the same transaction. One malformed record makes the whole page fail, so the runner must report it and back off, not loop.

**Speed.** With Drizzle's query builder, one page took a median of 126 ms. Most of that was building SQL text. Reusing one prepared statement per query brought it to 16 to 19 ms. The worst page was 63 to 110 ms during warm-up. These are Node numbers on a busy PC. A phone will be slower.

**First frame.** `useLiveQuery` returns an empty list on its first render, then fills in. For hidden events that means a hidden class shows for a moment. The prototype keeps the public API of the hidden events store and reads rows synchronously through `useSyncExternalStore`. The 8 files that use it did not change. Exam choices need the same treatment.

## 5. When to sync

| Moment | What exists today | Use |
| --- | --- | --- |
| Launch | `src/features/calendar/data/sync/startup.ts`, once per launch | after the root gate |
| Foreground | AppState feeding TanStack's focus manager in `src/api/query-managers.ts`; 5 minute cooldown in `startup.ts` | same hook, same cooldown |
| Reconnect | `onOnlineRegained` in `src/api/query-managers.ts` | reuse. It uses expo-network. NetInfo is not in the app. |
| After an edit | nothing | listen for changes on `sync_unsent`, wait about 2 seconds |
| Leaving the app | nothing | one attempt if the queue is not empty, no guarantee |
| Pull to refresh | `calendar-screen.tsx:222-225`, `activity-screen.tsx:143` | also call the runner |

The runner should be one module with one promise in flight: send, then pull, then run again if the queue changed. `src/features/notifications/data/notification-sync-runtime.ts` already compares generations this way and is the best model to copy.

**While the app is closed.** `expo-background-task` uses BGTaskScheduler on iOS and WorkManager on Android. The minimum interval is 15 minutes, the default is 12 hours, and the system decides the real time (https://docs.expo.dev/versions/latest/sdk/background-task/). The app has neither this package nor its iOS background mode, only `remote-notification` (`mobile/app.config.ts:226`). Adding it needs a new store build.

We do not need it. Unsent edits are safe on disk and go out at the next launch. The cost is that an edit made just before closing the app offline is not on the web until the phone app opens again.

## 6. Rollback and OTA safety

**What the migrator does (OBSERVED, by reading it and in a spec).** It reads the latest applied `created_at` and runs every bundled migration with a later `when`, in one transaction.

- **Database newer than the code:** nothing runs, nothing is logged, the app starts. This confirms R06 F11, which was an inference.
- **A migration with an older `when` than the last applied one is skipped silently.** Two branches merged in the wrong order can cause this, with or without sync.

**Rollback can also be automatic.** Expo returns to the previous update when a new one crashes before its first content (https://docs.expo.dev/eas-update/error-recovery/). This app migrates before its first content. So "new database, old code" can happen without anyone pressing a button (INFER). `mobile/RELEASES.md:73` already forbids using OTA to undo a database migration.

**Rules for sync migrations:**

1. Add tables and nullable or defaulted columns only. Never rename, drop or tighten.
2. Keep `when` increasing. A small CI check would catch a mistake.
3. Never write or delete the old MMKV blobs. Consider removing them only after no supported bundle reads them.
4. Drop sync triggers before pending migrations and check them after. The prototype does this.
5. Leave queue entries of unknown kinds alone. My first version acknowledged them unread, which would have lost edits after a rollback. It is fixed and has a spec.
6. If the server needs a newer schema than the app has, pause sync and keep the queue.

**What still works after a rollback to a bundle without sync (OBSERVED in specs):** old writes succeed, and their edits are queued and sent after the next update. Hidden events changed by the old bundle go to the blob and are merged by the backfill. The old bundle reads only the blob, so it does not see hidden events pulled or changed after the move (INFER). That is a visible but temporary step back.

## 7. Real size

Lines from `git diff --numstat` on the two patches (OBSERVED). Comments and blank lines are included.

| Production part | Triggers | Repositories |
| --- | --- | --- |
| Capture | +120 -0 | +144 -39 |
| Entity map | +77 -0 | +77 -0 |
| Hidden events from blob to rows | +196 -65 | +199 -65 |
| Tables, migration, reset, exports | +138 -1 | +134 -1 |
| Pull, queue reading, account connect | +312 -0 | +296 -0 |
| **Production total** | **+843 -66** | **+850 -105** |
| **Tests** | **+1,018 -48** | **+881 -48** |

The two options cost the same. The difference is where the lines go: triggers leave the repositories alone.

**Estimate for all six data types (INFER):**

| Remaining work | Production lines |
| --- | --- |
| Calendars: map entry, guard around `updateNames` | about 20 |
| Subject styles: map entry, "reset" as empty values instead of delete | about 30 to 60 |
| Exam choices: blob to rows, undo by key | about 150 to 200 |
| Environment and install marker, mass delete brake | about 40 to 80 |
| **Local half, all six, with the prototype** | **about 1,100 to 1,300** |
| Runner, HTTP, frozen batch, retry, error states | about 250 to 400 |
| Sign-in, account screen, first merge rules | not estimated |

Plan for at least as many test lines. Two things in this list are rules, not volume: calendars carry the server-side delete problem from R06 D1, and subject styles carry the identity question. The line counts do not show that difficulty.

35 existing test files mock `@/db`. Some may need the new exports (INFER, not run). Variant A would probably also break the two repository suites that mock query chains, 400 lines together.

## Corrections to earlier research

| Source | Claim | Finding |
| --- | --- | --- |
| R03 H3, 6.1 | Capture in repositories; triggers are the second choice | Reversed. OTA rollback decides it. Both work. |
| R03 6.1 | "Four SQLite repositories, one place each" | Checklist items are written by two repositories. |
| R03 6.1, 6.2 | Reset, import, seed and remote changes each need a bypass | Two guarded writes and one ordering rule. The danger is an **old** bundle's reset. |
| R03 6.3 step 5 | Add tombstones to domain tables, filter every read | Not needed. The delete is an entry in the queue. |
| R03 6.3 step 7 | Create the entry on blur or after a pause | Not needed. Repeated edits leave one entry. |
| R03 8.2 | Backfill with a "done" marker | Store the source text and apply the difference. |
| R06 F11 | Old code may meet a newer database (inferred) | Confirmed. It is silent. |
| R01 6.3 | "Write the entries inside the repositories" | Triggers do the same in the same transaction. |
| R01 6.3 | Frozen batch before sending | Keep it. Its simulation shows 29.8% bad runs without it. **Missing in my prototype.** |

## What was not covered

- **No device or simulator.** SQLite ran through Node's `node:sqlite` behind a small stand-in for the expo-sqlite API. Change events were emulated in two delivery styles. Timings and render counts on a phone are unknown.
- **Typecheck was not run.** A local hook blocks it and leaves it to CI. The full test suite was not run either, as asked.
- The change in `src/app/_layout.tsx` has no test of its own.
- `drizzle-kit generate` failed in the copy, so migration 0008 is written by hand and **has no snapshot file**. Generate it properly in real work.
- No network, no frozen batch, no per-record server version, no first merge rules, no detection of a restored or cloned phone, nothing on web.
- Calendars, subject styles and exam choices were not built.

## What would change my mind

- **Production stops using OTA, or never rolls back.** The main advantage of triggers goes away, and explicit repository code becomes the better choice.
- **A chosen sync engine brings its own capture.** Use that one.
- **On a slow Android phone, a page takes more than about 100 ms.** Use smaller pages of 50. That costs more renders but no design change.
- **The real change events arrive one by one across frames.** Then the render counts in section 4 need a new measurement.
- **The team does not want logic in SQL.** Take the repository patch and add a spec that compares the queue with a before and after snapshot for every exported write function.

## Open questions

| Question | Default |
| --- | --- |
| Triggers or repositories? | Triggers. |
| Ship the hidden events and exam moves before accounts? | Yes, one release earlier. It proves the migration without sync. |
| At what point should the mass delete brake stop? | More than 20 deletes and more than half of the synced records. |
| Should a rolled back bundle also see new hidden choices? | No. Accept the temporary step back and do not write the blob twice. |
| How long after an edit should sync start? | 2 seconds. |
| Page size? | 200. Measure on a slow Android phone first. |
| Add background sync? | No. |
