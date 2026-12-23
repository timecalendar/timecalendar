# C04. Design around an existing engine

Stance given to me: do not reinvent the wheel, use one. Date of every web and registry check: 2026-12-23.
Experiments: `/tmp/cloud-sync-spikes/engine` (never in the repository).
Labels: **OBSERVED** I ran it or read the source. **INFER** my reasoning. **NOT CHECKED** says so.

## Verdict

**The engine loses. Build our own small protocol, and borrow the list in Appendix C.**

The strongest candidate is the PowerSync client on the phone, talking to a small endpoint of our own. It works: I ran it.
It is much better than R02 thought. It still loses, for three reasons:

1. **It does not write less code.** It saves about 300 to 440 lines of queue and pull code on the phone. It costs about
   240 to 390 lines back on the phone, 50 to 100 on the server and 120 to 210 on the web (Appendix B).
2. **It does not remove the hard parts.** First merge, sign-out, restored server, calendar identity, refused text and
   cloned phones all stay ours. In my tests, a restored server, refused text and a cloned phone each lost an edit silently
   until I added our own code. For the clone, that is when the server recognises repeats by the engine's own id and counter.
3. **It puts a native binary on the save path** of a student who signed in, inside an app that ships by OTA.

R02 reached the right answer for partly wrong reasons. Three of its four objections to PowerSync do not hold, one of them pending a test on a
phone (Appendix A). If the owner still prefers an engine, sections 1 to 12 are a complete design. I would ship it only after the
device spike in section 8 passes.

---

## 1. The design in 15 lines

1. The phone keeps its tables, its Drizzle code and its expo-sqlite file. PowerSync's SQLite extension is loaded into it.
2. Generated triggers copy each edit into PowerSync's upload queue. They exist only while the student is signed in.
3. The PowerSync client sends the queue to **our** write endpoint, retries, downloads, and applies a page in one transaction.
4. There is no PowerSync service, no replication slot and no extra database. NestJS answers its download protocol itself.
5. The server stores one JSONB row per item, plus a typed link table for calendars.
6. Each account has one counter. Every accepted change takes the next number, under a lock on the account row.
7. Conflicts: per field, last arrival at the server wins. A delete always wins.
8. Every change carries its own random id, so a retry or a cloned phone is harmless.
9. A refused change never blocks the queue. It is kept on the phone with the reason.
10. After a database restore, the epoch changes and phones send back what the restore lost.
11. The web does not use the engine. Signed out, it stores in Dexie (X03). Signed in, it edits online.
12. First sign-in asks one question, only when both sides hold data.
13. A calendar has our own subscription id. The server's calendar id is a field that may change.
14. Hidden events, exam marks and tasks store a snapshot of their class (X02).
15. Exit: delete the extension and the triggers. The phone tables and the server tables are already ours.

Why this shape and not the full PowerSync service: with 300 records per account (R02), the service would add two or more
processes and a slot to save us an endpoint that took 40 lines in my test.

## 2. The student's experience, moment by moment

The texts are R07's (sections 5.1 to 5.12). Only differences are listed in the last column.

| Moment | What the student sees | Note |
| --- | --- | --- |
| Never signs in | Nothing new, except one Settings row: "Compte et synchronisation, Désactivé" | No triggers, no queue, extension not loaded |
| Opens the row | What syncs, what stays, three equal sign-in buttons, privacy line | R07 5.2 |
| First sign-in, empty account | "Envoi de vos données…", then "Vos données sont dans votre compte." with counts | No question |
| New phone, empty | "Vos données arrivent", then "Tout est là", with a link to notification settings | 1.0 to 1.7 s in my test, on one PC |
| Second phone with data | "Votre compte contient déjà des données", with calendar names, three choices | Point 5 |
| Edits offline | The edit shows at once. The row reads "En attente" | |
| Edits a title on the phone and a place on the tablet | Both kept | OBSERVED in both designs |
| Deletes on one, edits on the other | The item is gone. Undo recreates it | Point 2 |
| Text the server refuses, or too long | The text stays visible, with "Non synchronisé" and the reason in the account screen | **Needs our fix.** The plain engine shows the old text again |
| Session ends | Settings row "Reconnexion requise". Edits wait | Point 8 |
| Signs out | "Garder" or "Retirer" | R07 5.9. "Retirer" warns about unsent edits |
| Signs in again after "Garder" | No question for the same account | Point 5 |
| Opens the web, signed out | Hidden events, personal events and tasks work in this browser | X03 slices 1 to 6 |
| Opens the web, signed in | Same data as the phone. Offline: it can be read, not edited | Point 3 |
| Sync is paused by us | "Synchronisation en pause", only on the account screen | R08 5.8 |

## 3. Answers to the 12 points

### 1. Conflict unit and winner

**Answer.** Per field. The last change to arrive at the server wins. No device clock is used. Two arrivals cannot tie,
because the account row is locked.
**Reason.** It is PowerSync's own default ([docs](https://docs.powersync.com/handling-writes/handling-update-conflicts)) and
R10 J1 and J2. X01's simulator catches the per-record rule after 10 random scripts (`results/detect.txt`, R06-1).
**Strongest counter-argument.** A phone that was offline for three weeks reconnects and its old title replaces
yesterday's. Corrected device time would avoid that. I refuse it because a wrong clock then wins silently, and X01's
simulator catches that rule too (V3, after 156 scripts).

### 2. Delete against edit, undo, retention

**Answer.** Delete wins, always. The marker stays for the life of the account. Its content is kept 30 days, then blanked.
Undo of a delete creates a new item with a new id. Support may revive an item under its old id.
**Reason.** An edit sends only changed fields, so reviving from it would give a half item. The 30 days are the only way to
repair one student's mistake, because the shared cluster can only be restored whole (R10 J5).
**Counter-argument.** "I just added a note to that exam and it vanished." True. The student gets no message.
**Engine note.** The client removes the row on a `REMOVE` line. It never sees a tombstone, so no screen needs a filter.

### 3. Web when signed in, shared computer

**Answer.** Online edits only, through plain endpoints. The last loaded data stays readable. "Rester connecté" is off by
default, sign-out always clears the browser, and also ends the Keycloak session (R10 X13).
**Reason.** PowerSync's web storage is the weak spot of the engine. Its docs say the OPFS mode "can fail in private
browsing" and that on Safari "the database can fail to open after a page reloads"
([docs](https://docs.powersync.com/client-sdks/reference/javascript-web-storage)). It also costs 164 KB gzip of JavaScript
and 1.1 to 2.5 MB of wasm (R02).
**Counter-argument.** X03 2.4 shows that a shared queue is **cheaper** (230 to 370 lines against 350 to 580) and survives
a train tunnel. That is right, and only our own protocol can have it. This is a real cost of the engine.

### 4. Field groups and order

**Answer.** `time` is one field holding start and end. Title, colour, place and note are separate. A checklist item has
content, done and position. Position is a fractional text key, so one drag changes one row.
**Reason.** X01's simulator breaks separate start and end (after 674 scripts) and renumbering (after 2,167).
**Engine cost.** The client has no field groups. Its diff works per key, so the trigger must build a nested `time` object.
**Counter-argument.** Two phones may create equal positions. The id breaks the tie, so order is stable but arbitrary.

### 5. First sign-in with data on both sides

**Answer.** Ask on the device that signs in, only when both sides hold data. Show calendar names and counts.

| Choice | Effect |
| --- | --- |
| **Tout réunir** (recommended) | Everything is kept. The same item on both sides: the account's value wins, field by field. The phone fills fields the account **never set**. A field the account cleared stays cleared. |
| **Garder seulement les données du compte** | Second confirmation with counts. The phone's data is removed |
| **Annuler** | Signs out. Nothing changed |

**Undo.** Before the merge, the phone writes a copy of its database with `VACUUM INTO`, kept for 30 days. The server marks
each record that this merge created. "Annuler la réunion" removes those records from the account and restores the copy.
**Same school feed on both sides.** The server compares a hash of the feed address (R04 6.3) and keeps one calendar.
Hidden events use a key made from the calendar and the class id, so equal choices may exist twice. X02 treats two records
that resolve to one class as one.
**Counter-argument.** R09 and R01 say never ask, because students tap the first button. I ask because of the shared family
tablet (R10 X7): it is the only moment where someone can notice the wrong timetable.

### 6. Server storage and validation

**Answer.** One generic `sync_record` table, typed `user_calendar`. Validation in the write endpoint, one schema per kind.
**Reason.** The engine sends `{kind, id, changed fields}` and wants `{kind, id, all fields}` back. JSONB is that exact shape.
Merging one field is `payload || change`. The server does not need to read a student's notes.
**Counter-argument.** Typed tables let Postgres refuse bad data, and "no alert for a hidden class" (R10 4.2) must read
content. That later feature can read JSONB with one index, or move one kind to a table without changing the wire.

### 7. Calendars

| Who | "Remove" does |
| --- | --- |
| Signed-in student | Removes the subscription from the account, on every device. The server row stays |
| Signed-out holder | Removes it from that device. The server row is marked for deletion in 30 days if nobody else uses it |
| Old app that calls `delete` | Same as the signed-out holder. It receives 204 as today |
| 365-day purge | Skips a calendar that an account uses |

Only the server deletes a calendar row. Name, colour, visibility and position belong to the account. A rename while signed
in no longer changes the name that other holders see.
**Reason.** R04 6.1, R10 K3. The delete endpoint is not in production yet (V01), so it can still change for free.
**Counter-argument.** A signed-out student who asks for deletion waits 30 days. The privacy policy must say so.
**Engine note.** None of this comes from the engine.

### 8. Session end

**Answer.** On the phone, 400 days without use. On the web, 12 hours, or 30 days with "Rester connecté". The Settings row
shows "Reconnexion requise". Nothing on Home, no notification. Waiting edits stay and leave after sign-in as the same person.
**Reason.** A student who opens the app each September can pass 365 days (R10 K10).
**Counter-argument.** A student may edit for a year without knowing that sync stopped (R10 X10). The phone loses nothing,
but the account may be erased for inactivity. A mail before that date covers it.

### 9. Event identity

**Answer.** X02 as written. Each hidden event, exam mark and task keeps a snapshot: raw id, title, normalised title, start,
end, place, calendar hint, `hadTwin`. The class is found when reading, by content first, then by id. An orphan is never
deleted by sync.
**Record id.** Fixed key from kind, calendar and class id for hidden events and exam marks. Random id for tasks.
**Engine note.** The snapshot is one nested object, one field. It never merges in halves.
**Counter-argument.** Snapshots repeat the title and place in each row. At 300 rows this does not matter.

### 10. Client architecture

Triggers for capture, PowerSync's `ps_crud` for the queue, PowerSync's apply, our short connection sessions (5.4). No shared
sync package, because the web does not use the engine. The shared **rules** package (X03 3.2) is still built.
**Counter-argument.** This is the largest loss compared with our own protocol. X03 ran one 71-line core on SQLite and on
Dexie, with 300 hostile runs and no divergence.

### 11. What ships when

| When | What |
| --- | --- |
| Before accounts, useful to all | Refresh on return, status per calendar, snapshots (X02 7), tasks without a class, hidden events and exam marks as rows, delayed calendar delete, shared rules, web parity |
| First signed-in release | Sign-in, all six kinds on phone and web, first merge, sign-out, deletion, off switches, restore procedure |
| Later | Offline edits on the web, trash screen, export button, "no alert for a hidden class", replace a feed address |
| Refused | Any prompt to sign in, real-time, sharing, end-to-end encryption, a subscription, a backup file, a field-by-field conflict screen, the engine on the web |

### 12. Off switch, old clients, restore, deletion

- **Off.** `cloud-sync-enabled` makes our routes answer `503 SYNC_PAUSED`. The phone stops the engine and keeps the queue.
- **Old clients.** `426 CLIENT_TOO_OLD` pauses sync only. The PowerSync wire version is frozen inside each app build, so the
  server must answer that version for as long as the build lives.
- **Restore.** New epoch, restore point, number jump. Phones send back what was confirmed after the point (4.6).
- **Deletion.** Our data in one transaction, then Keycloak by a job (R04 8). Other devices get `410` and keep their data.

**Counter-argument.** For each of these the engine's own reaction is wrong or crude, so our wrapper must act first. The SDK
retries every 5 seconds with 10% of random delay and no growing wait
(`AbstractStreamingSyncImplementation.js:179,404,799`, OBSERVED).

## 4. Server

### 4.1 Tables

The base is R04 4.1, with R10's corrections. `account_deletion` and the calendar `orphanedAt` column are R04's, unchanged.

```sql
CREATE TABLE app_user (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  issuer        text NOT NULL,
  subject       text NOT NULL,
  epoch         int    NOT NULL DEFAULT 1,   -- raised by the restore runbook
  restore_rev   bigint NOT NULL DEFAULT 0,   -- head_rev found in the backup
  head_rev      bigint NOT NULL DEFAULT 0,   -- op_id and checkpoint of the protocol
  created_at    timestamptz NOT NULL DEFAULT now(),
  last_seen_at  timestamptz NOT NULL DEFAULT now(),
  UNIQUE (issuer, subject)
);

CREATE TABLE sync_record (
  user_id       uuid NOT NULL REFERENCES app_user (id) ON DELETE CASCADE,
  kind          text NOT NULL,
  record_id     text NOT NULL,
  rev           bigint NOT NULL,
  payload       jsonb NOT NULL DEFAULT '{}', -- absent key: never set. null: cleared
  deleted_at    timestamptz,
  recovered_rev bigint NOT NULL DEFAULT 0,   -- newest copy accepted after a restore
  merge_id      uuid,                        -- first merge that created it, for undo
  updated_at    timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, kind, record_id),
  CHECK (octet_length(record_id) BETWEEN 1 AND 512 AND record_id = btrim(record_id)),
  CHECK (octet_length(payload::text) <= 65536)
);
CREATE UNIQUE INDEX sync_record_rev ON sync_record (user_id, rev);
CREATE INDEX sync_record_to_blank ON sync_record (deleted_at) WHERE deleted_at IS NOT NULL AND payload <> '{}';

CREATE TABLE sync_change (                   -- one row per accepted or refused change
  user_id     uuid NOT NULL REFERENCES app_user (id) ON DELETE CASCADE,
  change_id   text NOT NULL,
  refused     text,                          -- null when accepted
  created_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, change_id)
);                                           -- removed after 400 days, the longest session

CREATE TABLE user_calendar (
  user_id         uuid NOT NULL REFERENCES app_user (id) ON DELETE CASCADE,
  subscription_id text NOT NULL,             -- equals sync_record.record_id for kind 'calendar'
  calendar_id     uuid NOT NULL REFERENCES calendar (id) ON DELETE RESTRICT,
  source_key      text NOT NULL,             -- hash of the normalised feed address
  PRIMARY KEY (user_id, subscription_id),
  UNIQUE (user_id, calendar_id),
  UNIQUE (user_id, source_key)
);
CREATE INDEX user_calendar_calendar ON user_calendar (calendar_id);
```

I ran a simpler form of the first three tables (`exp/schema.sql`). I did not run this exact SQL.

### 4.2 Endpoints

| Route | Who calls it | Purpose |
| --- | --- | --- |
| `GET /v1/me/sync-state` | our wrapper | epoch, restore point, counts, calendar names |
| `POST /v1/sync/changes` | `uploadData()` and the web | write |
| `POST /v1/ps/sync/stream` | PowerSync client | download |
| `GET /v1/ps/write-checkpoint2.json` | PowerSync client | "which revision contains my writes?" |
| `GET /v1/sync/records` | web | read everything, or after a revision |
| `POST /v1/me/merges/:id/undo` | phone | remove what one merge added |
| `DELETE /v1/me` | phone, web | delete the account |

Limits: body 1 MB, 200 changes, 64 kB per item, 5,000 live records, 30 calendars, name 100 (R10 J17, K11).

**Write request**

```json
{
  "protocol": 1,
  "epoch": 1,
  "changes": [
    { "changeId": "9f0c…", "op": "PATCH", "kind": "personal_event", "id": "abc@timecalendar.app",
      "fields": { "title": "Révision", "note": null } },
    { "changeId": "51ab…", "op": "PUT", "mode": "merge", "mergeId": "7d1e…", "kind": "calendar", "id": "sub_4c…",
      "fields": { "token": "…", "name": "M1", "color": "#3F51B5", "visible": true, "position": "a0" } },
    { "changeId": "c2d7…", "op": "DELETE", "kind": "checklist_item", "id": "3f…" }
  ]
}
```

**Write response, always 200 when the request itself is valid**

```json
{
  "headRev": "131",
  "results": [
    { "changeId": "9f0c…", "status": "applied" },
    { "changeId": "51ab…", "status": "merged", "keptId": "sub_01…" },
    { "changeId": "c2d7…", "status": "applied" }
  ]
}
```

| Status | Meaning | Phone |
| --- | --- | --- |
| `applied` | Stored, or already stored by an earlier try | Completes the queue entry |
| `gone` | The item was deleted | Completes it. The next download removes the row |
| `merged` | Same feed as a calendar the account has | Completes it. The next download brings the kept one |
| `refused` | `INVALID_TEXT`, `TOO_LONG`, `INVALID_VALUE`, `ACCOUNT_FULL` | Moves it to `sync_refused`, then completes it |
| `unknown_kind` | Server older than the app | Moves it to `sync_refused`, sent again after a new release |

**Download request**, sent by the SDK: `{"buckets":[{"name":"account[\"u1\",1]","after":"120"}],"parameters":{"epoch":1}, …}`.

**Download answer**, `application/x-ndjson`, one object per line. This is what my test server sent and the SDK accepted:

```json
{"checkpoint":{"last_op_id":"131","write_checkpoint":"131","buckets":[{"bucket":"account[\"u1\",1]","checksum":0,"priority":3,"subscriptions":[{"default":0}]}],"streams":[{"name":"account","is_default":true,"errors":[]}]}}
{"data":{"bucket":"account[\"u1\",1]","data":[{"op_id":"131","op":"PUT","object_type":"personal_event","object_id":"abc@timecalendar.app","subkey":"","checksum":0,"data":"{\"title\":\"Révision\",\"rev\":131}"}]}}
{"checkpoint_complete":{"last_op_id":"131"}}
{"token_expires_in":3600}
```

`GET /v1/ps/write-checkpoint2.json?client_id=…` answers `{"data":{"write_checkpoint":"131"}}`.

- `op_id` is the account revision. The bucket name carries the epoch.
- The client applies a download only at `checkpoint_complete`, in one transaction.
- **The checksum is constant 0.** The client only adds up what it receives (`operations.rs`, `storage_adapter.rs:244-251`).
  It accepts this, but the engine's integrity check is then gone. A real hash is possible and costs about 20 lines.
- The SDK calls `write-checkpoint2.json` the "legacy" mode. The newer one is still marked alpha.

### 4.3 Write transaction

1. `SELECT … FROM app_user WHERE id = $1 FOR UPDATE`. No row: `410`.
2. The request's epoch differs: `409 EPOCH_CHANGED`. Nothing is applied.
3. For each change, in order, inside a savepoint:
   1. `INSERT INTO sync_change … ON CONFLICT DO NOTHING`. Already there: return its first result.
   2. Validate. Reject NUL and half surrogates before Postgres does.
   3. Read the record. It is deleted: `gone`, unless support revived it.
   4. `PATCH`: `payload = payload || fields`. A `null` stays as an explicit null.
   5. `PUT` with `mode: "merge"`: only keys that are **absent** from the payload are added.
   6. `PUT` with `mode: "recover"` (after a restore): accepted when the row's old revision is above `recovered_rev`.
   7. `DELETE`: set `deleted_at`. For a calendar, also remove the link and maybe set `orphanedAt`.
   8. Nothing changed: no new revision. Otherwise `head_rev + 1`.
   9. A database error rolls back this savepoint only and records `refused`.
4. Update `head_rev`, commit.

### 4.4 Errors

| HTTP | Code | Wrapper |
| --- | --- | --- |
| 401 | | One token refresh, then wait. Only Keycloak's refusal ends the session (R10 Y7) |
| 409 | `EPOCH_CHANGED` | Disconnect, run 4.6, connect |
| 410 | `ACCOUNT_DELETED` | Disconnect, drop triggers, keep data, sign out |
| 413 | `TOO_LARGE` | Split the batch in two |
| 426 | `CLIENT_TOO_OLD` | Disconnect, "Mise à jour requise" |
| 429, 503 | `SYNC_PAUSED` | Disconnect, own growing wait, respect `Retry-After` |

The wrapper must disconnect the engine in each of these cases. Otherwise it calls again every 5 seconds.

### 4.5 Three traps in our server (OBSERVED in code)

- `app.use(compression({ level: 1 }))` in `server/src/config/configure-main-app.ts` holds back a streamed answer. The stream
  route needs an exception, or a flush after each line.
- The global `forbidNonWhitelisted` rejects any field the SDK adds later. The stream route must read the raw body.
- NestJS runs 3 replicas. The client waits until the stream shows its own write. If the upload went to another replica, that
  stream must notice. The stream reads `head_rev` once per second while it is open. NOT TESTED: I ran one process.

### 4.6 After a database restore

Runbook: `epoch = epoch + 1`, `restore_rev = head_rev`, `head_rev = head_rev + 1,000,000`.
The phone, before it connects:

1. Reads `sync-state`. The epoch differs from the stored one.
2. In one transaction, queues a full `PUT` with `mode: "recover"` for every row whose `rev` is above `restore_rev`, and a
   `DELETE` for every entry of the last 30 days in `sync_deleted`. Stores the new epoch.
3. Connects. The new bucket name forces a full download, which waits until the queue is empty.

OBSERVED with steps 1 to 3 without the delete log: a new item and a newer title survived on both phones, and a deleted item
came back. The delete log and `recovered_rev` are my additions and are NOT TESTED.

**Without this work the plain engine loses data** (OBSERVED). With the real PowerSync service, both phones silently dropped
everything made after the backup. With my endpoint and no fix, the two phones stayed different for good.

## 5. Mobile

### 5.1 Packages

| Package | Version | Use |
| --- | --- | --- |
| `@powersync/common`, `@powersync/shared-internals` | 2.5.1, 1.6.1 | Client logic, no native code |
| `@powersync/react-native` | 2.4.4 | HTTP stream through `expo/fetch` |
| `powersync-sqlite-core` pod and Maven package | 0.5.5 | The extension, about 0.4 to 0.5 MB per architecture |
| `@op-engineering/op-sqlite` | none | Not installed. The SDK loads it only when no adapter is given |

NOT CHECKED: that Metro and the pods accept the missing `op-sqlite`, the path and signature of the iOS library inside Expo,
and any real device. This is a two-day spike and the first gate.

### 5.2 Local changes

| Change | Detail |
| --- | --- |
| `user_calendars` | New `subscription_id`, `color`, `position`, `rev` |
| `personal_events`, `checklist_items`, `subject_overrides` | New `rev`. Position becomes text. `deleted_at` from Flutter is dropped (R10 Y5) |
| `hidden_rules`, `exam_marks` | New tables, filled from the two MMKV blobs (X05: +196 -65 for the first) |
| `sync_meta` | Account id, epoch, environment, install marker |
| `sync_refused`, `sync_deleted` | Refused changes. Deletes of the last 30 days |

`rev` is a local column that the server fills. It is not in the triggers, so it never makes an edit.

### 5.3 Triggers

X05's entity map generates these and the engine's `put` and `delete` statements. This form ran in my test.

```sql
CREATE TRIGGER sync_personal_event_u AFTER UPDATE ON personal_events
WHEN OLD.title IS NOT NEW.title OR OLD.color IS NOT NEW.color OR OLD.starts_at IS NOT NEW.starts_at
  OR OLD.ends_at IS NOT NEW.ends_at OR OLD.location IS NOT NEW.location OR OLD.description IS NOT NEW.description
BEGIN
  INSERT INTO powersync_crud (op, id, type, data, metadata)
  VALUES ('PATCH', NEW.uid, 'personal_event',
          powersync_diff(json_object('title', OLD.title, …), json_object('title', NEW.title, …)),
          lower(hex(randomblob(16))));          -- the change id
END;
```

- No guard is needed while the engine applies a download. It ignores such writes (`crud_vtab.rs:102`, OBSERVED).
- `updateNames` still needs a guard, or a server name looks like a rename by the student (X05).
- X05's launch order stays: drop triggers before a migration, install them after.
- **The queue is a list of events, not a set.** Checklist text is saved on each keystroke
  (X05 section 1, `mobile/src/features/event-checklists/data/repository.ts:43`). Typing 40 letters makes 40 queue rows, 40 change ids and 40 server rows.
  `uploadData()` must fold neighbours into one change. X05's own dirty set does not have this problem.

### 5.4 Connection

The engine normally holds a stream open. We do not need real time, so the wrapper runs short sessions:
launch, return to the front, network back, 2 seconds after an edit, pull to refresh. It connects, waits until the queue is empty
and one checkpoint is complete, waits 10 seconds, and disconnects.

```ts
await checkState()                       // epoch, paused, deleted, too old
await powersync.connect(connector, { params: { epoch }, retryDelayMs: 5000 })
await untilIdle(10_000)
await powersync.disconnect()
```

### 5.5 One database file, two owners

The engine wants an asynchronous adapter. Our code uses expo-sqlite's synchronous API on one connection.

- **OBSERVED.** A 27-line adapter over a synchronous connection works.
- **OBSERVED.** The engine's transactions span several `await`s. Code of ours that continued after a promise met an open
  transaction 30 times in 1,160 steps and 39 times in another 1,160. Writes from timers, like taps, met none in 710.
- **Fix.** A `write()` helper that tries again on the next task when a transaction is open. All write functions use it, about
  17 for the six kinds (X05 section 2).
- **Refused: a second connection.** The app's synchronous write would wait up to 5 seconds
  (`mobile/src/db/index.ts:50`) for a transaction that needs the same JavaScript thread to finish. INFER, not tested.

### 5.6 OTA and rollback

**OBSERVED.** A file with these triggers, opened by code that does not load the extension, refuses every save:
`no such table: main.powersync_crud`. Reads still work.

Three rules make this safe:

1. The pull request that adds the native library also adds its loading when the database opens. The runtime version is a
   fingerprint (`mobile/app.config.ts:189`), so no bundle for that binary can lack it.
2. If loading fails, the app drops the triggers at once, keeps working, and marks "send everything again".
3. The extension is loaded only when `sync_meta` holds an account. A student without an account never depends on it.

Compare: our own protocol needs no native part except the sign-in storage, and can be fixed by OTA from end to end.

### 5.7 Speed (OBSERVED on a PC, not a phone)

| Rows | File, plain to with engine | Download on second phone | Longest pause |
| --- | --- | --- | --- |
| 300 | 160 to 284 KB | 383 ms | 195 ms |
| 6,300 | 1.2 to 3.7 MB | 282 ms | 97 ms |

The engine keeps a second copy of each row, so the file is 2 to 3 times larger.

## 6. Web

- **Signed out:** Dexie with one record per item, as X03 decided. No engine.
- **Signed in:** TanStack Query reads `GET /v1/sync/records`. Edits call `POST /v1/sync/changes` with the same body as the
  phone, one change each, shown at once and undone on failure.
- **Session:** server-side, cookie `__Host-tc_session` (R05 11.2). The browser never holds a token.
- **First sign-in with data in the browser:** same question and rules as the phone.
- **Storage:** one Dexie database for signed-out data, none for the account. Closing a shared computer leaves nothing.
- **Paused or offline:** edit buttons say that saving is unavailable. The data stays readable while the tab is open.

Why not PowerSync here: X03 5.2 saw the second tab fail with `opfs-sahpool`, and WebKit private windows fail. The vendor's own
page confirms both kinds of limit. The engine would be about 13 times larger than the data (R02 section 2).

## 7. Identity and account

R05 and X04 stand. The engine changes only three things.

| Subject | Design |
| --- | --- |
| Realm | Own realm on the Lyro Lab Keycloak, 26.8.4 before Google and Apple (V01) |
| Phone token | Offline token in secure storage, this device only. One refresh at a time. Realm and client idle 400 days |
| Server check | Issuer, audience, `typ` equal to `Bearer`, `azp` (X04) |
| Engine token | `fetchCredentials()` returns the Keycloak access token. The SDK sends it as `Authorization: Token …`, so our guard must accept that word on two routes |
| Another person signs in | Compare `sub`. Different: R07 5.10 asks. The queue of the old account is cleared, never sent |
| Sign out, keep | Disconnect, drop triggers, `powersync_clear(0)`, keep the rows. Do not define the raw table's `clear`, or the rows go too (OBSERVED: 2 rows kept) |
| Sign out, remove | Warn about unsent edits, disconnect, empty the tables, cancel reminders and alerts |
| Account deleted | Data first, Keycloak by a job, fence against a race, ledger for restores (R04 8, R08 6.4). Two-step confirmation, no new sign-in (R10 J15) |

**Signing in again after "keep"** (OBSERVED). A new item made meanwhile was sent. An item deleted on the other phone stayed
deleted. An item deleted on this phone while signed out came back. The last one is on purpose: R06 forbids sending deletes
made while signed out.

**Weak point.** R10 J10 wants a "kept" state that remembers confirmed revisions. `powersync_clear` erases the engine's
state, but `rev` lives in our tables, so we keep it. Rows with a known `rev` are then not sent as new. NOT TESTED.

## 8. Operations and rollout, in order

This design adds **no** service, slot, database or bucket storage. That was the point of serving the protocol ourselves.

| Step | Content | Gate |
| --- | --- | --- |
| 0 | Two-day spike on an iPhone and an Android phone: load the extension in expo-sqlite, sync 300 rows, roll back an update | Fails: stop, use our own protocol |
| 1 | Before accounts: list of point 11. Calendar delete becomes a delayed delete before #706 reaches production | |
| 2 | Native parts in one store build: secure storage, URL scheme, PowerSync library with its loading code | R11 option A |
| 3 | Preprod: realm, tables, write endpoint, stream endpoint, switches off | Simulator, 4 clients, planted bugs found |
| 4 | Restore drill: back up, edit, restore, watch phones recover | Nothing lost |
| 5 | Production, dark. Then team, then beta, then all, with sign-ups off between steps | R11 5.4 |
| 6 | Web accounts | |

**Watch:** refused changes by reason, queue age, share of `401`, streams open, time to first full download, restores.
**Alert:** any refused change with `INVALID_TEXT`, `refused` above 0.5%, more than one epoch change.

**If the owner wants the vendor's service instead** (design A, also OBSERVED working, service 1.31.1): give it a small
Postgres of its own in the cluster and publish from a small dedicated source database. Set `max_slot_wal_keep_size`. In my test
the slot was lost at the cap, then the service made a new one by itself and clients went on. It used 130 to 138 MB, and its
Postgres 50 to 157 MB, when idle. The vendor advises far more in production (R02 5.2). It buys checksums and a supported wire.
It costs a service, and it behaves worst after a restore.

## 9. Edge cases

### 9.1 The five the coordinator asked for

| Case | Plain engine (OBSERVED) | This design |
| --- | --- | --- |
| **Cleared fields** (R10 1.1) | A cleared field reaches the other phone. The queue holds an explicit null | Server keeps absent, null and value apart. A first merge fills only absent keys |
| **Restored server** (R10 1.1) | Service: both phones lose newer edits. Own endpoint: phones stay different | 4.6. Epoch in the bucket name, `rev` per row, restore point, number jump |
| **Calendar whose server id changes** (K2) | The engine knows nothing about it | The engine's id is `subscription_id`. `id` is a normal field. An `AFTER UPDATE OF id` trigger moves cached events and activity in the same transaction, then alerts are registered again. NOT TESTED |
| **Ids up to 512 bytes of any text** (K5) | A 392-byte id with spaces, quotes and emoji came through exact | Trim on both sides in one migration, check bytes, no pattern |
| **Cloned phone** (K13) | Both copies share `client_id` and the counter. A batch id built from them **loses the clone's edits silently** | Random id per change, made inside the trigger. Both phones kept everything. The server ignores `client_id` |
| **Text Postgres refuses** (Y1) | NUL: the edit is dropped and the old text comes back without a word. Half emoji: becomes U+FFFD on the phone, then accepted | `sync_refused` keeps the text and the reason. The screen shows the refused text first |

### 9.2 Others

| Case | Verdict | How |
| --- | --- | --- |
| Lost reply, double send | Cover | Change id table. In the fuzz test |
| App killed at any point | Cover | Queue and rows are in one file. In the fuzz test |
| One change fails for an unknown reason | Cover | **One stuck upload also stops all downloads** (OBSERVED, both designs). After 5 failures of one batch, send its changes one by one and set the bad one aside |
| Item or batch too large | Cover | R10 Y3, Y4. Bytes, not items |
| Rolled back bundle resets the database | Cover | Its deletes would be queued by our triggers. Environment marker, and stop above 20 deletes and half of the rows (X05) |
| Unknown kind or field in an old app | Cover | The engine stores unknown kinds aside (`ps_untyped`). A `PATCH` never touches unknown fields. After an update, ask for a full download |
| Two spellings of an accent | Cover | NFC in the shared rules, before the key is built (R10 Y2) |
| Duplicate calendar arrives before the old one is removed | Cover, risky | `put` with a second conflict clause on `id`. A failing `put` would stop the whole download. NOT TESTED |
| Damaged local file | Accept | Sign in again, download everything |
| Late edit from a forgotten laptop | Accept | Same as point 1 |
| Delete made after a backup, then a restore | Accept above 30 days | 4.6 |
| Two people on one account | Refuse | One line of help |
| Real-time cursor, sharing, history of edits | Refuse | Owner's scope |

### 9.3 How it was tested

| Test | Result |
| --- | --- |
| Random edits, clears, deletes, restarts, lost replies, offline, 3 phones | 72 runs, 2,880 steps, 0 bad |
| Same, server told to forget deletes | Found in 2 of 6 runs |
| First version of my checker | Reported 9 false losses in 24 runs. It counted refused inserts and items deleted before sign-in. Fixed |

This checker is weaker than X01's. It proves that all sides end equal and that nothing vanishes without a delete. It does not
prove that the right value won.

## 10. Size estimate

Production lines, all six kinds. Basis in Appendix B. Sign-in, account screens and web parity are the same in every design and
are left out.

| Part | This design | Our own protocol |
| --- | --- | --- |
| Phone, sync only | 1,280 to 1,650 | 1,350 to 1,700 |
| Server, sync only | 710 to 1,060 | 660 to 960 |
| Web, signed in | 350 to 580 | 230 to 370 |
| **Total** | **2,340 to 3,290** | **2,240 to 3,030** |
| Test lines | About the same again, plus a native test build | About the same again |

Tickets: R11 counts 41 to 50 pull requests for the whole feature. This design adds about 3 (device spike, native packaging,
stream endpoint) and removes about 2 (queue, pull). **Net: 42 to 51.** INFER.

## 11. The three weakest points

1. **We would serve a wire format that nobody supports us on.** It is described in one file of the vendor's repository
   (`sync.md`). There is no test suite for other servers. Each app build freezes one version of it. When the vendor drops the "legacy"
   checkpoint call, an SDK upgrade becomes a protocol migration. We would own a protocol after all, and not even one we designed.
2. **Two owners of one database file, and a native library on the save path.** Open transactions, missing extension, rollback: each
   has a fix, but each is a new way to break "save", the one thing that must never break.
3. **The engine is silent where students lose trust.** A refused edit reverts, one stuck change stops all downloads, a
   restored server erases newer edits. The defaults suit a company database with an administrator, not a student's only copy.

## 12. What would make me drop it, or choose it

**Drop it at once if** the device spike fails, the extension adds a second SQLite to the iOS build, or the vendor removes raw tables.

**Choose it over our own protocol if** one of these becomes true:

- Accounts hold tens of thousands of records, so a full download is no longer a cheap repair.
- Real-time or shared calendars enter the scope. Then use the vendor's service, not my endpoint.
- Two or more Lyro Lab apps need sync, so one service and one skill set serve all.
- The PowerSync web client works in Safari and private windows, so phone and web share one engine.
- Our own simulator still finds new data loss after the first signed-in beta.

---

## Appendix A. Candidates checked again

### A.1 R02's four objections to PowerSync

| R02 5.2 | Finding | Holds? |
| --- | --- | --- |
| 1. The slot can fill the shared cluster | Real for a slot on the shared cluster. Avoidable: a small Postgres of its own, a cap on kept logs (OBSERVED: the service recovers), or no slot at all with our endpoint. NOT CHECKED: whether DigitalOcean lets us set the cap | **No**, not as a reason to exclude |
| 2. `op-sqlite` clashes with `use_frameworks` | True for `op-sqlite`. But the extension loads into Expo's own SQLite 3.53.3 with Expo's build flags (OBSERVED, Linux), and expo-sqlite 58 has `loadExtensionSync`. The SDK accepts another adapter | **No**, pending a device test |
| 3. Turning a local table into a synced one deletes data | True for PowerSync's own JSON tables. Raw tables keep our tables. Sign-in is "create triggers and queue every row" (OBSERVED) | **No** |
| 4. DigitalOcean is not on the setup page | Still true. It does not matter without a slot | Partly |

Corrections to R02: the newest **stable** service image is 1.31.1. Tag 1.32.2 exists only as `1.32.2-next`. `op-sqlite` 18.2.5 is
the newest version the SDK allows.

### A.2 The others

| Candidate | Facts today | Why it is not the pick |
| --- | --- | --- |
| **TanStack DB** | 1.0.0-rc.1.10, still a release candidate. The Expo SQLite package accepts expo-sqlite `^55` or `^57`, we use 58 | See A.3. Also moves our data into its tables |
| **RxDB** | 17.7.2. Good replication protocol. The free SQLite storage is a trial "not made for production"; the real one is Premium ([page](https://rxdb.info/rx-storage-sqlite.html)) | Breaks "no paid subscription" on the phone |
| **WatermelonDB** | 0.28.0, 2025. Active repository, 11,803 stars | Own native SQLite and models, so every query is rewritten. Its protocol uses a server time as cursor and aborts a whole push when one record changed |
| **Legend-State** | 2.1.15 stable. Sync is in the next major version | State library, whole-value persistence. Same rewrite of reads |
| **SignalDB** | Core 2.1.1. Active, 694 stars | Fits a small web client. In-memory queries, no use of our SQLite tables |
| **Electric, Zero, Replicache** | Not opened again beyond versions | Ruled out by R02: read path only, own server cache, or in maintenance |

### A.3 X03's two claims about TanStack DB

**No transaction across collections: confirmed.** The current guide says "Separate acceptance calls do not form one atomic
IndexedDB transaction across Collections" (`docs/collections/indexed-db-collection.md:211`,
[source](https://github.com/TanStack/db/blob/main/docs/collections/indexed-db-collection.md)).
**No row migrations: confirmed.** The database `version` only adds stores ("Store creation is additive", lines 136 to 140). SQLite
persistence has a `schemaVersion` per collection. Its README describes a reset and a new certification, not a way to transform
rows. X03 saw an error on a change. For data that exists only in the browser, neither is acceptable.

## Appendix B. Item by item: what we would still write

Production lines for six kinds. **M** measured by X05 or X03 on real code. **E** their estimate. **C** mine, from my test code.

| Work | Our own protocol | PowerSync client, our endpoint | What the engine really gives |
| --- | --- | --- | --- |
| Capture guards, triggers, entity map | 240 (M: 120 + 77 for three kinds) | 240 | Nothing. Raw tables make triggers our job, says its documentation |
| Hidden events and exam marks from blob to rows | 350 to 400 (M: 196, E: 150 to 200) | 350 to 400 | Nothing |
| Tables, migration, reset | 138 (M) | 138 | Nothing |
| Calendars, subjects, install marker, delete brake | 90 to 160 (E) | 90 to 160 | Nothing |
| Queue reading, applying a page, account connect | 312 (M) | 120 to 160 (C) | **Saves about 150 to 190** |
| Runner: HTTP, retry, frozen batch, states | 250 to 400 (E) | 100 to 150 (C) | **Saves about 150 to 250** |
| Adapter, native packaging, write helper, loading rules | 0 | 200 to 330 (C) | Costs |
| Refused changes, folding keystrokes | in the runner | 40 to 60 (C) | Costs |
| **Phone total** | **about 1,350 to 1,700** | **about 1,280 to 1,650** | **About equal** |
| Server write endpoint, validation, calendar link, deletion | 600 to 900 (E, X01's raw core is 178) | 600 to 900 | Nothing |
| Server download | about 60, in the same request | 110 to 160 (C: 40 dense lines) | Costs |
| Web, signed in | 230 to 370 (E, shared core) | 350 to 580 (E, online only) | Costs |
| First merge, sign-out, calendar identity, restore | ours | ours | Nothing |
| New binary, new licence, new upgrade work | none | yes | Costs |

**Where the bugs are.** X01's own protocol is not free of risk. Its simulator found a wrong value after 2,029 random scripts
(`results/long-101.txt`), involving a crash and a restore. Another came after 1,001 scripts, in a long script with sign-outs, a
repeated request and a restore (`n201.txt`). Two later runs I opened, of about 1,100 scripts each, found none (`n301`, `n304`).
I did not look for the cause. Restore and sign-out are precisely the parts that PowerSync leaves to us. The part it would take over, queue and pull, is where X03's 71-line core passed 300 hostile runs.

**The best argument for the engine** is not lines but years: other apps have already met the odd crashes and slow networks.
That is worth something. It is not worth much here, because those apps mostly run the vendor's service, tables and driver (INFER). We would replace
all three, so little of that experience reaches us.

## Appendix C. What our own design should borrow

| # | Borrow | From | Why |
| --- | --- | --- | --- |
| 1 | Random id per change, made in the same statement as the edit | My clone test | A counter loses edits on a cloned phone |
| 2 | Answer 200 with a result per change, and keep refused text on the phone | PowerSync, [write path](https://docs.powersync.com/handling-writes/writing-client-changes) | One bad change must never stop the rest |
| 3 | Show the student's refused text, never the old one | My NUL test | The engine's silent revert is its worst moment |
| 4 | Let downloads continue when an upload is stuck | The engine does the opposite | Unsent fields keep their local value (X05 already does this) |
| 5 | Apply only at a complete checkpoint, with rows and cursor in one transaction | PowerSync | No half state. X05 measured 2 renders |
| 6 | "Show nothing that lacks my own writes" | PowerSync write checkpoint | Our single push-then-pull request gives it for free |
| 7 | Epoch in the cursor, restore point, `rev` per row, number jump of a million | My restore test, R08, R10 | Without them, phones differ for good |
| 8 | List of confirmed deletes for 30 days, sent again after a restore | My restore test | Otherwise deleted items return |
| 9 | `WHEN OLD.x IS NOT NEW.x` in triggers, null-safe | PowerSync raw tables | `!=` misses a cleared field |
| 10 | Flag during apply, checked in one place, like `is_in_sync_local` | `crud_vtab.rs:102` | One guard instead of one per trigger |
| 11 | Per-field "changed" names, and "the account's value plus my unsent fields" | WatermelonDB, [sync details](https://watermelondb.dev/docs/Implementation/SyncImpl) | Same rule as X05's dirty set. A second maintained project uses it |
| 12 | Send the value I believed the server had | RxDB `assumedMasterState`, [replication](https://rxdb.info/replication.html) | Not to decide a winner. Cheap way to log real conflicts and learn how often they happen |
| 13 | Keep unknown fields aside, ask for a full pull after an update | PowerSync `_extra` pattern | Old apps must not destroy new data |
| 14 | Jepsen test ideas for PowerSync: offline, kill, pause, then compare all clients | [jepsen-powersync](https://github.com/nurturenature/jepsen-powersync) | Good list of faults for X01's simulator |
| 15 | `@powersync/node` with a 40-line adapter endpoint as a second, independent client in server tests | My test code | A client we did not write finds what our own client hides |

**Packages worth using as they are:** Dexie on the web (X03), a small published package for fractional positions, `expo-secure-store`.
**Test suites worth reusing:** X01's simulator with its planted bugs, first. Then item 14.
**One rule for the wire format:** `{kind, id, changed fields, change id}` up, `{kind, id, rev, all fields}` down, one number per account.
It is nearly PowerSync's own shape. If the scope ever grows, item 15 proves that the engine can be put on top without touching the data.

## Appendix D. Not checked

- Any phone, simulator or iOS build. All client tests ran on Linux with Node's SQLite.
- Whether DigitalOcean allows logical replication to a self-hosted reader, or the log cap.
- The stream through our ingress, with compression, or across several replicas.
- `subscription_id` swap, the second conflict clause, `recovered_rev`, the delete log, merge undo, short sessions.
- Behaviour of a real Keycloak token with the PowerSync client. My tests used a local signing key.
- X01's report was not published when I wrote this. I read its code and result files as they stood.

## Appendix E. Run it again

`/tmp/cloud-sync-spikes/engine/exp`: `backend.mjs` (write and stream endpoints), `adapter.mjs`, `scen.mjs` (scenarios for the
vendor's service and for our endpoint), `fix3.mjs` (all fixes and the fuzz test), `rollback.mjs`. The extension test inside Expo's
SQLite is `/tmp/cloud-sync-spikes/engine/exposqlite/t.c`. They need a Postgres 14 on port 39432 with `schema.sql`.
