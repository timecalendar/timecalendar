# R04: What we build in the backend

Research date: 2026-12-23. Code read at `origin/main` `02f4ed27`. Paths without a prefix are in this repository. `platform/`, `quest/`, `<sister-app>/` and `tasks/` are the sibling repositories. `nest-shared` is the installed `@lyrolab/nest-shared` 2.13.1.

## Summary

1. **Build it ourselves, and keep it small:** four new tables, one sync endpoint, one attach endpoint, one account-deletion path. No new service.
2. **Ship Design A:** one generic `sync_record` table (JSONB payload, one row per item), plus a thin typed `user_calendar` link table for the joins the server really needs.
3. **Cursor:** a per-user revision counter, incremented under a lock on the user's row. It lost 0 changes in my test. A global sequence and a timestamp each lost about 26%.
4. **Conflicts:** last write wins per record, by clock-corrected edit time. Deletes are tombstones. Replaying a push changes nothing.
5. **Today there is no user, no auth on public routes, no rate limit and no client version header.** The auth and rate-limit parts exist in `nest-shared`; they are just not used here.
6. **A calendar can be hard-deleted by anyone who holds its token** (PR 706). Sync creates more holders, so this must be guarded first. As deployed today, PR 706 is in preprod and not in production.
7. **Duplicate feeds:** merge them inside one account when they attach. Never merge across accounts in v1.
8. **Account deletion needs a fence and a lock.** Without them, a leftover access token brings the account back: 147 times out of 150 in my test.
9. **Do not build** silent push, real-time, or a link between notification subscriptions and accounts. The device keeps handling its own notifications.
10. **Row volume is not the problem. The shared database is:** one node, no standby, 21 databases, and documented as PostgreSQL 14, which reached end of life on 2026-11-12.

## Recommendations, ranked by confidence

| # | Recommendation | Confidence | Why |
|---|---|---|---|
| 1 | Refuse to delete a calendar that an account references, in both the delete endpoint and the retention job. Do this before any account exists. | Very high | Code read, guard tested |
| 2 | Use a per-user revision counter as the cursor. Reject global sequences, timestamps and `xid8` snapshots. | Very high | All four tested under concurrency; documented practice |
| 3 | Protect account deletion with a stored fence, checked under a lock on the identity. | Very high | Race reproduced and fixed |
| 4 | Apply auth only to the new controllers. Leave every existing route anonymous. | Very high | `SharedAuthModule` registers no global guard |
| 5 | Ship the generic record table plus the `user_calendar` link (Design A). | High | One code path, one migration for all entities |
| 6 | Use one `POST /v1/sync` that pushes, then pulls. | High | One round trip, safe to retry |
| 7 | Resolve conflicts with last write wins per record, with tombstones. | High | Matches the stamp `subject_overrides` already carries |
| 8 | Merge duplicate feeds within an account at attach time. | High | Event uids are the same across duplicate rows |
| 9 | Keep notification subscriptions per device and unlinked from accounts. | High | Fewer personal data links, no change needed |
| 10 | Confirm the PostgreSQL version and settle the database's future before launch. | High on the need, medium on the shape | Conflicting evidence on the current version |
| 11 | Keep a removed calendar for 30 days when its last account link goes, instead of deleting it at once. | Medium | Protects a signed-out device that still uses it |
| 12 | Add no silent push. Pull on launch, foreground and reconnect. | High | Owner ruled out real-time; delivery is not guaranteed |

## 1. The backend as it is

Everything in this section is OBSERVED unless marked.

### 1.1 Shape and stack

- NestJS 11, TypeORM 0.3.31, BullMQ, Redis, Firebase Admin 14.6. Modules are listed in `server/src/app.module.ts:36-75`. None concerns users or auth.
- 22 migrations, each in its own transaction (`server/src/data-source.ts`). They run at boot in every replica when `RUN_MIGRATIONS` is set (`server/src/main.ts:20-52`). House rules for safe DDL already exist: a 5 s lock timeout, `NOT VALID` then `VALIDATE`, and concurrent index builds.
- The validation pipe rejects unknown fields with a 400 (`server/src/config/configure-main-app.ts:23-29`). A sync payload must therefore be an opaque object, validated separately. Otherwise a newer client breaks against an older server.
- The JSON body limit is Express's default, 100 kB (`body-parser/lib/utils.js:64`). Only `/v1/migration-reports` has its own parser (`configure-main-app.ts:16-22`). An account with 150 records is about 48 kB, so a heavy first upload would hit 413 without a dedicated limit.

### 1.2 Auth and rate limiting

- The only guard is a static API token, used on one internal controller (`server/src/modules/shared/guards/auth.guard.ts:6-24`, `modules/fetch/controllers/fetch.controller.ts:8`).
- There is no rate limiting anywhere.
- No client sends its version. The server cannot tell old builds from new ones today.
- The web app calls the API from its own server (`web/src/modules/calendar/data/calendarServerFns.ts`), so the API sees every web user as one IP address. Rate limits must be per account, never per IP.

### 1.3 Calendars

- `calendar.token` has a plain index, not a unique one (`server/src/modules/calendar/models/calendar.entity.ts:24-26`).
- Creating a calendar always mints a new row and token. There is no lookup by URL (`modules/calendar-sync/services/calendar-sync.service.ts:66-92`).
- The token is the only authorization. Renaming is visible to every holder, and the last write wins (`modules/calendar/controllers/calendar-v1.controller.ts:44-65`).
- `POST /v1/calendars/delete` hard-deletes the calendar for every holder (`calendar-v1.controller.ts:67-82`, `calendar.repository.ts:342-353`).
- The feed URL is never returned to clients (`models/dto/calendar-for-public.dto.ts:4-12`). A client alone cannot re-create a deleted calendar.
- Event uids come from the feed, or from a deterministic hash (`modules/fetch/pipes/generate-uid-pipe.ts:2-23`). Two rows for the same feed give the same uids, so hidden events, exams and checklists survive a switch from one row to the other.

### 1.4 Calendar refresh and its cost

- Each calendar row is fetched from the school at most every 30 minutes (`modules/fetch/constants.ts:12`). Two rows for one feed cost two fetches, two copies of the events and two change histories.
- The scheduled refresh is switched off in production (`SYNC_CALENDARS_CRON` is empty). Changes are only detected when some client opens the app.
- A request with a deleted token simply omits that calendar (`calendar-sync-all.service.ts:142-255`). Nothing says "gone".
- **The mobile app assumes this cannot happen.** `mobile/src/features/calendar/data/sync/sync.ts:91-95` states that held tokens always come back, and treats only a fully empty answer as a failure. On a partial answer it replaces the whole events table (`sync/repository.ts:58-76`). The missing calendar stays listed and silently loses its events.

### 1.5 Notifications

- Subscriptions belong to an FCM token, not to a person. Each `PUT` replaces the calendar list, with a generation counter against stale writes (`modules/notification-subscription/repositories/notification-subscription.repository.ts:79-299`).
- The app registers for FCM only after the user grants permission (`mobile/src/features/notifications/data/registration.ts`).
- There is no silent push. Every message is sent at high priority (`modules/firebase/services/firebase.service.ts:18-71`).
- The change fan-out already hit the cursor problem that sync will face. It reads 60 seconds behind so it never skips a row whose commit is still in flight (`modules/notification-pipeline/repositories/notification-outbox.repository.ts:20-25`).

### 1.6 Retention (PR 706)

- A nightly job deletes calendars not opened for 365 days, 500 at a time (`modules/data-retention/repositories/data-retention.repository.ts:14-42`). It also deletes any row whose `deletedAt` is set.
- It knows nothing about accounts.
- PR 706 is not in the production image recorded in `platform`, and is in the preprod one. The delete rules can still change before they reach production.
- INFERRED from the 2026-08-29 counts: about 279,000 of 444,072 calendars would be eligible on the first runs.

### 1.7 Clients, contract and tests

- The API contract is generated into `openapi/` and `mobile/src/api/generated`, and CI fails when it is stale (`.github/workflows/ci-build-deploy.yml:622-633`, `ci-mobile.yml:99`).
- Flutter builds call unversioned routes, so `/v1` is written into each controller path and global versioning stays off (`calendar-v1.controller.ts:24-38`).
- Tests build the schema from the entities. Checks and partial indexes must therefore be declared on the entities, or covered by a migration test like `data-retention.migration.test.ts`.

### 1.8 What `nest-shared` and the siblings already give us

| Need | Available | Note |
|---|---|---|
| Token verification | `auth`: JWKS, issuer check, `JwtAuthGuard` | Its README says the guard is global. The compiled module registers no `APP_GUARD` (`dist/auth/shared-auth.module.js`), so it can be scoped per controller. |
| First-sign-in user row | `createUserProvisioningGuard` | Keyed on issuer and subject. Leave its cache off: it could outlive a deletion. |
| Keycloak admin calls | `keycloak-admin`, with `forTest()` | `deleteUser`, `logoutUser` |
| Rate limits | `rate-limit`, per identity, Redis | Needs `@nestjs/throttler`. Allows requests through when Redis is down. |
| Only accept our app's access tokens | `tasks/.../auth/access-token.guard.ts` | **Copy this.** Its comment notes that `JwtAuthGuard` alone also accepts ID tokens and tokens of any other client in the realm. |
| Recent sign-in check | `tasks/.../auth/recent-sign-in.guard.ts` | 5 minutes, answers 403 |
| Durable account deletion | `<sister-app>/.../account-deletion` with a retry sweep | Better model than Quest |
| Block a deleted identity | `tasks/.../users/erased-subjects.ts` | Same idea as my fence |
| Record sync | Nothing | I searched six sibling repositories. |

## 2. Experiments

I ran a throwaway PostgreSQL 14.25 under `/tmp`, on a private socket, and removed it afterwards. No shared container or database was touched. The scripts are in `/tmp/r04/bench` until that folder is cleaned. The machine is a laptop under WSL2 with other work running (load average 8 to 15), so read the times as orders of magnitude.

### 2.1 Which cursor loses changes

Eight writers with transactions of up to 15 ms, one reader polling for rows above its cursor, 12 seconds.

| Cursor | Committed | Never seen by the reader |
|---|---|---|
| Global `bigserial` | 1,513 | **399 (26%)** |
| `updated_at` timestamp | 1,534 | **402 (26%)** |
| Per-user counter, one user | 248 | **0** |

The first two fail because numbers are handed out when a row is written, and rows appear when their transaction commits. A slow transaction with a low number commits after the reader has moved past it. PostgreSQL documents only that sequence values are distinct, not that they follow commit order.

The counter works because `UPDATE app_user SET head_rev = head_rev + n` locks the user's row until commit. The next writer waits, so numbers and commits stay in the same order. The price is that one user's writes run one at a time, which is irrelevant for a person with a few devices.

### 2.2 Why not `xid8` snapshots

This is the usual lock-free alternative. In a separate 5-second test it lost nothing. Then I left one write transaction open **in a different database of the same server**:

| Situation | Committed | Hidden from the reader |
|---|---|---|
| Nothing else running | 735 | 0 |
| Open write in another database | 313 | **313, until it closed** |

I found this by accident: in the first run, 1,487 of 1,525 changes were hidden while my own bulk insert ran in another database. The table above is the controlled repeat.

Nothing is lost, but sync stops for everyone. TimeCalendar shares its server with about 20 other databases, so any long migration elsewhere would freeze our sync. Rejected.

### 2.3 Deleting an account while a token is still valid

One connection deletes the account and records a fence. Another provisions the same identity at the same moment.

| Protection | Accounts that came back |
|---|---|
| Fence checked with `NOT EXISTS` | **147 of 150** |
| Same fence, both sides holding a lock on the identity | **0 of 150** |

The check alone fails because the insert waits on the old row's unique key, then continues with a snapshot taken before the fence existed.

### 2.4 The proposed push statement

- Three devices with shuffled offline batches and random replays ended identical, and equal to the latest edit, in 40 of 40 rounds. Edit times were correct in this test; wrong clocks were not simulated.
- Replaying a push changed 0 rows.
- A write from an old client kept a field it did not know: `{"a":2,"future":9}`.
- Deleting a calendar linked to an account failed on the foreign key. The retention-style query skipped it.

### 2.5 Size and speed

6,000 accounts with 150 records each, 900,000 rows:

| Measure | Result |
|---|---|
| Table and indexes | 439 MB, 511 bytes per record |
| Full download for one account | about 48 kB of JSON before compression |
| Pull with nothing new | 0.5 ms median |
| Push of 1 change | 3.7 ms median, 19.3 ms p95 |
| Push of 200 changes | 13.6 ms median, 39.1 ms p95 |
| Counting one account's records for a quota | 0.6 ms median |

## 3. Design space

### 3.1 How to store the data

| Option | For | Against | Verdict |
|---|---|---|---|
| **A. Generic record table, JSONB** | One endpoint, one pull query, one conflict rule. A new entity needs a validator and no migration. | The database checks less. Server features on the content are clumsier. | **Ship** |
| **B. One typed table per entity** | Real columns and constraints. Good when the server computes on the content. | Six tables and mappings now. Each new field is a migration and three regenerated clients. | Second choice |
| C. One document per user | Simplest to write. | Any two edits conflict. Every change resends everything. | Reject |
| D. Sync engine (PowerSync, Electric) | Mature replication. | Both need logical replication on the shared server, and another service to run. I did not check how each handles writes. | Reject here; R02 covers engines |
| E. CRDT | Merges concurrent text. | We have no shared text editing. | Reject |

The server never computes on personal events, checklists or course overrides. That is the main reason for A. Sharing and server-sent reminders would change that, and both are out of scope.

### 3.2 Established practice behind the choices

- **Per-user counter:** Replicache documents this as its "per-space version" strategy, for data that divides cleanly into units, at about 50 pushes per second per space. Here the space is one user.
- **Push rules:** WatermelonDB requires a fully transactional push, server-side change tracking that ignores client values, tombstones, and tolerance for already-created and already-deleted records. I follow these.
- **One difference:** WatermelonDB aborts a push when a record changed since the last pull. I resolve it on the server with last write wins, since these records are small and belong to one person.

### 3.3 Payload versions

1. Within a collection, changes only add fields. A breaking change gets a new collection name.
2. The server merges the top level of the payload and never drops a missing key. To clear a field, a client sends `null`.
3. The server is always deployed before the clients that need it.
4. A collection the server does not know returns a per-record status and never fails the batch.
5. An app that learns a new collection resets its cursor and downloads everything again. At about 48 kB this is cheaper than migration logic.

## 4. Design A: the one I would ship

### 4.1 Schema

Written for PostgreSQL 14. I ran this DDL, except `sync_device` and the `calendar` column, which I added afterwards.

```sql
CREATE TABLE app_user (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  issuer        text NOT NULL,
  subject       text NOT NULL,
  epoch         uuid NOT NULL DEFAULT gen_random_uuid(), -- changes after a restore
  head_rev      bigint NOT NULL DEFAULT 0,               -- the cursor source
  compacted_rev bigint NOT NULL DEFAULT 0,               -- tombstones up to here are gone
  created_at    timestamptz NOT NULL DEFAULT now(),
  last_seen_at  timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT app_user_issuer_subject_key UNIQUE (issuer, subject),
  CONSTRAINT app_user_rev_check CHECK (compacted_rev BETWEEN 0 AND head_rev)
);

CREATE TABLE sync_record (
  user_id         uuid NOT NULL REFERENCES app_user (id) ON DELETE CASCADE,
  collection      text NOT NULL,
  record_id       text NOT NULL,
  rev             bigint NOT NULL,
  payload         jsonb,                    -- null on a tombstone
  payload_version smallint NOT NULL DEFAULT 1,
  edited_at       timestamptz NOT NULL,     -- client time, corrected and capped
  edited_by       uuid NOT NULL,            -- device id, breaks ties
  deleted_at      timestamptz,
  updated_at      timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, collection, record_id),
  CONSTRAINT sync_record_tombstone_check CHECK ((payload IS NULL) = (deleted_at IS NOT NULL)),
  CONSTRAINT sync_record_id_check CHECK (record_id ~ '^[A-Za-z0-9_.-]{1,64}$'),
  CONSTRAINT sync_record_size_check CHECK (octet_length(payload::text) <= 16384)
);
CREATE UNIQUE INDEX sync_record_user_rev_key ON sync_record (user_id, rev);
CREATE INDEX sync_record_tombstone_idx ON sync_record (deleted_at) WHERE deleted_at IS NOT NULL;

-- Which accounts use which calendar. RESTRICT is the last line of defence.
CREATE TABLE user_calendar (
  user_id     uuid NOT NULL REFERENCES app_user (id) ON DELETE CASCADE,
  calendar_id uuid NOT NULL REFERENCES calendar (id) ON DELETE RESTRICT,
  source_key  text NOT NULL,                -- hash of the normalised feed URL
  created_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, calendar_id),
  CONSTRAINT user_calendar_source_key UNIQUE (user_id, source_key)
);
CREATE INDEX user_calendar_calendar_idx ON user_calendar (calendar_id);

-- Both the fence and the to-do list for Keycloak.
CREATE TABLE account_deletion (
  issuer              text NOT NULL,
  subject             text NOT NULL,
  requested_at        timestamptz NOT NULL DEFAULT now(),
  identity_deleted_at timestamptz,
  attempts            int NOT NULL DEFAULT 0,
  PRIMARY KEY (issuer, subject)
);

-- For support, version counts and safe compaction. No device name or model.
CREATE TABLE sync_device (
  user_id      uuid NOT NULL REFERENCES app_user (id) ON DELETE CASCADE,
  id           uuid NOT NULL,
  platform     text NOT NULL,
  app_version  text NOT NULL,
  acked_rev    bigint NOT NULL DEFAULT 0,
  last_sync_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, id)
);

ALTER TABLE calendar ADD COLUMN "orphanedAt" timestamptz; -- last account link removed
```

That makes four core tables. `sync_device` is a fifth, and the first thing to cut.

No email or name is stored. Keycloak holds them, and the token carries them for display.

### 4.2 Collections

| Collection | Record id | Payload | Source on mobile |
|---|---|---|---|
| `calendar` | server calendar id | alias, color, visible, position | `user_calendars` |
| `personal_event` | existing uuid | title, color, startsAt, endsAt, location, description | `personal_events` |
| `checklist_item` | existing uuid | eventUid, content, isChecked, order | `checklist_items` |
| `subject_override` | hash of the normalised key | key, title, color, emoji, note | `subject_overrides` |
| `hidden_event` | hash of the event uid | uid | `hiddenEvents.set` blob |
| `hidden_name` | hash of the name | name | `hiddenEvents.set` blob |
| `exam_override` | hash of kind and key | kind, key, state | `examOverrides.set` blob |

- **Hashed ids** are UUID v5 of the natural key. They keep ids short, safe and equal on every device. The normalisation must match exactly on web and mobile, so pin it with shared test vectors.
- **Hidden events and exams are JSON blobs today** (`mobile/src/storage/index.ts:47-48`). They must become one record per entry. Otherwise hiding one event on the phone overwrites the one hidden on the tablet.
- **`personal_events` has no `updatedAt`** (`mobile/src/db/schema.ts:65-78`). The mobile app needs that column before it can sync.
- **The calendar token is not in the payload.** The server joins it in on download, so the secret stays in one place.

### 4.3 The sync endpoint

`POST /v1/sync`, authenticated, body limit 512 kB, at most 200 changes per request.

```jsonc
// request
{
  "protocol": 1,
  "device": { "id": "uuid", "platform": "ios", "appVersion": "4.2.0" },
  "clientNow": "2026-12-23T02:00:00.000Z",
  "cursor": "epoch.120",            // null on first sync
  "changes": [
    { "collection": "personal_event", "id": "uuid", "v": 1,
      "editedAt": "2026-12-22T18:04:11.000Z", "payload": { "title": "Révision" } },
    { "collection": "checklist_item", "id": "uuid", "v": 1,
      "editedAt": "2026-12-22T18:05:00.000Z", "payload": null }   // delete
  ]
}
// response 200
{
  "cursor": "epoch.131",
  "hasMore": false,
  "reset": false,
  "results": [ { "collection": "personal_event", "id": "uuid", "status": "applied" } ],
  "records": [ { "collection": "calendar", "id": "uuid", "rev": 131, "v": 1,
                 "payload": { "alias": "M1", "color": "#3F51B5", "visible": true, "position": 0 },
                 "calendar": { "token": "...", "name": "...", "schoolName": "..." } } ]
}
```

| Result status | Meaning | What the client does |
|---|---|---|
| `applied` | Stored | Clear the pending flag |
| `unchanged` | Replay, or a newer edit won | Clear the flag; the winner is in `records` |
| `invalid` | Failed validation | Keep locally, stop retrying, report it |
| `unsupported` | Unknown collection | Keep, retry after an update |
| `quota_exceeded` | Account is full | Keep locally, show it in sync settings |

One bad record must never block the queue, so every change gets its own result.

| HTTP | Code | Client behaviour |
|---|---|---|
| 401 | | Refresh the token, then show "sign in again" |
| 410 | `account_deleted` | Turn sync off, keep local data |
| 426 | `client_too_old` | Pause sync; the app keeps working |
| 429 | | Wait for `Retry-After` |

### 4.4 The push transaction

```sql
BEGIN;
-- 1. Lock the user and reserve n numbers. No row means the account is gone: 410.
UPDATE app_user SET head_rev = head_rev + $n, last_seen_at = now()
 WHERE id = $user RETURNING head_rev - $n AS base;

-- 2. Apply everything in one statement.
INSERT INTO sync_record AS r (user_id, collection, record_id, rev, payload, edited_at, edited_by, deleted_at)
SELECT $user, c.collection, c.id, $base::bigint + c.ord, c.payload,
       least(c.edited_at, now()), $device, CASE WHEN c.payload IS NULL THEN now() END
FROM ROWS FROM (jsonb_to_recordset($changes::jsonb)
       AS (collection text, id text, payload jsonb, edited_at timestamptz))
     WITH ORDINALITY AS c (collection, id, payload, edited_at, ord)
ON CONFLICT (user_id, collection, record_id) DO UPDATE SET
  rev = EXCLUDED.rev, edited_at = EXCLUDED.edited_at, edited_by = EXCLUDED.edited_by,
  deleted_at = EXCLUDED.deleted_at, updated_at = now(),
  payload = CASE WHEN EXCLUDED.payload IS NULL THEN NULL
                 ELSE coalesce(r.payload, '{}') || EXCLUDED.payload END
WHERE (EXCLUDED.edited_at, EXCLUDED.edited_by) > (r.edited_at, r.edited_by)
RETURNING r.collection, r.record_id, r.rev;
COMMIT;

-- 3. Pull, in the same request.
SELECT * FROM sync_record WHERE user_id = $user AND rev > $cursor ORDER BY rev LIMIT 500;
```

- **Idempotency** comes from the `WHERE` clause. A replay has the same edit time and device, so it changes nothing. No idempotency-key table is needed.
- **Clock correction:** the API adds `serverNow - clientNow` to each `editedAt` and caps it at now. A phone set to 2030 cannot win forever.
- **Duplicates in one batch** make PostgreSQL raise an error. Keep only the latest edit per record before the statement.
- **Validation** runs before the transaction, with one zod schema per collection. It covers lengths, colours, and `endsAt` after `startsAt`. Unknown keys are kept.
- **Edit against delete:** the later one wins, so an edit made after a delete brings the record back.

### 4.5 Cursor, reset and restore

The cursor is an opaque string, `epoch.rev`. The server answers `reset: true` with a full download when:

- the cursor is empty;
- the cursor is older than `compacted_rev`, because some deletions are no longer known;
- the epoch differs.

On a reset, the client deletes local records that were synced before, have no pending edit and are missing from the download. It pushes the rest.

**After any database restore, rotate every epoch.** Otherwise this happens: a device is at revision 120, the restore goes back to 100, and another device writes 101 to 130. The first device resumes from 120 and never sees 101 to 120. Rotation makes every device re-upload what it has, so the server heals from the phones. It is one line in the restore runbook: `UPDATE app_user SET epoch = gen_random_uuid()`.

**Compaction:** a nightly job deletes tombstones older than 180 days and raises `compacted_rev`, under the same user lock.

### 4.6 Quotas

| Limit | Value | Reason |
|---|---|---|
| Live records per account | 5,000 | About 30 times my assumed average |
| Payload | 16 kB | Longest realistic note |
| Changes per request | 200 | 13.6 ms median in my test |
| Calendars per account | 30 | The web app stops at 12 |
| Sync requests | 60 per minute per account | Per identity, never per IP |

Mobile text fields have no length limit today, so some existing local records may exceed the caps. They come back as `invalid` and stay on the phone.

### 4.7 Endpoints

| Route | Purpose |
|---|---|
| `POST /v1/sync` | Push, then pull |
| `POST /v1/me/calendars/attach` | Attach calendars by token, merging duplicates |
| `GET /v1/me` | Account summary for the settings screen |
| `DELETE /v1/me` | Delete the account; needs a recent sign-in |
| `POST /v1/calendars/sync` | Like today's route, but also lists `missing` tokens |

The last one is new because today's route returns a bare array, and changing that would break old apps. It also crosses the point where ADR 051 asked to revisit the per-controller `/v1` prefix. My default is to keep the prefix.

## 5. Design B: typed tables

This has the same endpoints, cursor and conflict rule. Only the storage changes.

```sql
CREATE TABLE user_personal_event (
  user_id uuid NOT NULL REFERENCES app_user (id) ON DELETE CASCADE,
  id uuid NOT NULL,
  title varchar(500) NOT NULL, color varchar(9) NOT NULL,
  starts_at timestamptz NOT NULL, ends_at timestamptz NOT NULL,
  location varchar(500), description varchar(8000),
  rev bigint NOT NULL, edited_at timestamptz NOT NULL, edited_by uuid NOT NULL, deleted_at timestamptz,
  PRIMARY KEY (user_id, id), UNIQUE (user_id, rev), CHECK (ends_at >= starts_at)
);
-- and the same five sync columns on user_checklist_item, user_subject_override,
-- user_hidden_event, user_exam_override and user_calendar
```

- Pull becomes a `UNION ALL` over six tables, ordered by revision.
- Old clients become harder: an unknown field has no column, so the server drops it.
- Choose B if the server must read this content, for example to send personal-event reminders.
- **A to B is a cheap move later.** The wire format does not change, so one collection can move at a time with no app update.

I have not run the SQL in this section.

## 6. How calendars attach to an account

### 6.1 The problem sync itself creates

1. The phone and the tablet are signed in. Sync gives both the same token.
2. The tablet signs out and chooses "keep the data on this device". It still holds the token.
3. Later, someone removes the calendar on the tablet.
4. The tablet calls `POST /v1/calendars/delete`. The calendar is hard-deleted, and the phone loses it.
5. The phone gets a partial answer and silently shows an empty calendar (section 1.4).

The same happens with an old share link, or with a deletion that was queued before the device signed in. Queued deletions are retried on launch, reconnect and foreground (`mobile/src/features/calendar-sources/data/user-calendars/pending-deletes.ts:109-200`).

### 6.2 The rules I propose

| Action | Result |
|---|---|
| Anonymous delete, no account link | Deleted, as today |
| Anonymous delete, linked to an account | Answers 204 as today, but the row stays |
| Remove while signed in | Tombstone and unlink. It disappears from all the account's devices. |
| Last account link removed | Set `orphanedAt`. Delete after 30 days if nobody opened it since. |
| Retention at 365 days | Skips linked calendars |
| Calendar gone anyway | Listed in `missing`; the app says so and offers to import again |

```sql
DELETE FROM calendar c WHERE c.token = $1
  AND NOT EXISTS (SELECT 1 FROM user_calendar l WHERE l.calendar_id = c.id);
```

The retention query needs the same condition. Without it, one linked calendar would make the foreign key reject the whole batch. Do not reuse `deletedAt` for the 30-day delay, because the retention job deletes those rows immediately.

### 6.3 Duplicate feeds

A student who imports the same school URL on two devices has two rows with different tokens.

| Option | Result | Verdict |
|---|---|---|
| 1. Leave both | Two entries in the list. Mobile keeps one event per uid (`sync/repository.ts:85-98`), so the second calendar looks empty. Fetch cost doubles. | Reject |
| 2. **Merge within the account at attach** | One calendar. The second device switches to the first one's id and token. | **Ship** |
| 3. One shared feed for all users | Large saving in fetches and storage. | Later, as its own project |
| 4. Client-side detection | Impossible: clients never see the URL. | Reject |

Attaching works like this, under the user lock:

1. Look up each token. Unknown tokens return `missing`.
2. Compute `source_key`: a SHA-256 of the normalised URL, plus `customData` when present.
3. Insert the link. If the `source_key` already exists, return `merged` with the existing calendar.
4. The device replaces its local id and token, and sends its notification subscription again.

Normalise carefully: `webcal` becomes `https`, and the host is lowercased. Leave the query string alone. A missed match leaves a visible duplicate; a wrong match hides a real timetable.

Option 3 needs care. Some school URLs may contain a personal secret, and merging across people would tie them together. It should wait until we can measure how many rows share a URL.

### 6.4 Rename

Renaming while signed in changes the account's alias. It no longer changes `calendar.name`, which every holder of the token sees. Signed-out users keep today's behaviour. ADR 050 named accounts as its reason to revisit this rule.

## 7. Notifications across several devices

**Change nothing in v1.** Each device builds its subscription from its local calendar list, which sync now keeps up to date.

| Case | Result |
|---|---|
| Phone and tablet both subscribed | Both notify, as today |
| Calendar added on the phone | The tablet subscribes the next time it opens. Accepted gap. |
| Calendar merged as a duplicate | The device sends its subscription again with the kept id |
| Sign out and remove data | The app calls the existing unsubscribe route |
| Sign out and keep data | Notifications continue, because the calendars are still there |
| Account deleted | Same: the device keeps its calendars and its notifications |
| Lost phone | We cannot stop its notifications remotely. Accepted. |

Leaving subscriptions unlinked also means we never store which push token belongs to which person.

**Silent push:** not in v1.

- Apple treats background notifications as low priority, does not guarantee delivery, and advises no more than two or three per hour.
- Firebase may downgrade high-priority Android messages that show nothing to the user.
- Our app has no push token until the user allows notifications, so many devices are out of reach.

The app must pull when it opens in any case. A silent push could only be a hint on top of that.

## 8. Deleting an account

`DELETE /v1/me` needs a sign-in less than 5 minutes old.

```sql
BEGIN;
SELECT pg_advisory_xact_lock(hashtextextended($issuer || '|' || $subject, 0));
INSERT INTO account_deletion (issuer, subject) VALUES ($issuer, $subject) ON CONFLICT DO NOTHING;
UPDATE calendar SET "orphanedAt" = now() WHERE id IN (/* calendars linked only to this user */);
DELETE FROM app_user WHERE issuer = $issuer AND subject = $subject;  -- cascades to everything
COMMIT;
```

1. **Our data goes first,** in one transaction. It never waits for Keycloak.
2. **A job then deletes the Keycloak user** and retries until it succeeds. A 404 counts as done. This is the sister app's pattern.
3. **Creating a user takes the same lock and checks the fence.** A fenced identity gets 410.
4. **The fence row is removed one hour after Keycloak confirms.** Access tokens live 5 minutes.
5. **Signing up again** with the same Google account creates a new Keycloak subject, so the fence does not block it. INFERRED; test it.

Other devices get 410, or a failed token refresh. They must turn sync off, keep their data, and never upload it again without a new sign-in.

| Leftover | Treatment |
|---|---|
| Backups | Up to 7 days in the provider's recovery window. State it in the privacy policy. |
| Restore of an older backup | It brings deleted accounts back. Keep a list of recent deletions outside the database and replay it. |
| Calendars | Stay as anonymous rows, so the phone keeps working. Normal retention applies. |
| Logs | Record the internal user id only, never the subject or email |

**Store rules.** Apple requires deletion to start inside the app and to remove the personal data; disabling is not enough. Google Play also requires a public web page for deletion requests, so the web app needs one.

**Sign in with Apple.** Apple says such apps should revoke the user's tokens through its API, and that needs a token or a fresh authorization code. There are two ways:

- Let Keycloak store Apple's tokens. Its "Store Tokens" option exists, but guideline 5.1.1(v) restricts keeping social network tokens off the device. Whether that covers Apple's own tokens is unclear.
- Get a fresh code from the recent sign-in that deletion requires, exchange it and revoke at once. Nothing is stored. I prefer this one, but a brokered sign-in gives that code to Keycloak and not to us. The auth research should settle it.

## 9. Load

Assumptions, not measurements: 60,000 users (`docs/mobile/ota/02-options.md:188` in git history), 150 records per account, 2 devices, 5 opens per device per day, and a peak at 10 times the average. With no prompt to sign in, I expect the low end.

| Accounts | Records | Storage | Syncs per day | Peak per second |
|---|---|---|---|---|
| 3,000 (5%) | 450,000 | 0.2 GB | 30,000 | 3 to 4 |
| 6,000 (10%) | 900,000 | 0.44 GB (measured) | 60,000 | 7 |
| 18,000 (30%) | 2.7 million | 1.3 GB | 180,000 | 21 |

- For scale, `calendar_log` was 6.95 GB on 2026-08-29, and the server handled 7,686 successful calendar syncs on 2026-08-25, before the start of term.
- The API runs 3 replicas with 5 connections each. A 4 GB node allows 97 connections, for all 21 databases.
- Merging duplicates lowers the number of school feeds we fetch.
- `active-users-metrics.service.ts:54-57` counts people by the set of tokens they send. Two synced devices will count as one person. The daily active number will drop without any user leaving, so note the date on the dashboard.

## 10. The database

| Fact | Source | Status |
|---|---|---|
| One node, 2 vCPU, 4 GB, no standby, 21 databases, about 29 GB | `platform/docs/projects/<another-app>-argocd/research/production-readiness.md:25-54`, 2026-09-30 | OBSERVED in docs |
| PostgreSQL 14 | Same file, and later notes from November | OBSERVED in docs |
| "The managed cluster's major" is 18 | `platform/docs/runbooks/lyrolab-keycloak-upgrade.md`, added 2026-11-15 | OBSERVED, **conflicts** |
| PostgreSQL 14 reached end of life on 2026-11-12 | postgresql.org and DigitalOcean | OBSERVED |
| DigitalOcean began forced upgrades that day | Search result for its release notes; I did not open the notice | Partly checked |

Either the cluster was upgraded around 12 November, or Keycloak uses another one. I had no cluster access to check. Three things follow:

- **If it is still on 14,** a forced upgrade can happen at any time. DigitalOcean says a major upgrade causes unpredictable downtime, cannot be rolled back, and makes earlier backups unusable for point-in-time recovery.
- **Recovery is all or nothing.** Restoring one database means cloning the whole cluster and copying ours out.
- **Sync changes what is at stake.** Today most of this database can be fetched again from schools. Synced personal data cannot, although every signed-in phone has a full copy and the epoch rule lets it heal.

The sync tables need foreign keys to `calendar`, so they must live in the same database. If more isolation is wanted, move the whole TimeCalendar database to its own cluster, as the sister app and Tasks did. DigitalOcean is also starting to block standby nodes and plans above 4 GB on new Standard clusters, so check that before choosing one.

## 11. Observability

TimeCalendar has four dashboards and no alert (`platform/terraform/envs/observability/timecalendar.tf`). Existing rules apply: no token, URL, email or id in labels, logs or traces.

| Signal | Labels | Watch for |
|---|---|---|
| `sync_requests_total` | outcome, platform | Alert above 2% server errors for 15 minutes |
| `sync_duration_seconds` | phase | Alert at p95 above 500 ms |
| `sync_changes_total` | collection, status | `invalid` or `quota_exceeded` rising after a release |
| `sync_resets_total` | reason | Should be close to zero |
| `sync_accounts`, `sync_devices` | platform | Adoption |
| `calendar_attach_total` | outcome | How common duplicates are |
| `calendar_delete_blocked_total` | caller | Proof that the guard matters |
| `account_deletion_pending_age_seconds` | none | **Alert above 1 hour** |
| `sync_client_protocol_total` | protocol | When an old protocol can be retired |

## 12. Rollout with old apps in the field

| Client | Impact |
|---|---|
| Flutter | None. Uses unversioned anonymous routes and never deletes on the server. |
| Current React Native, no sync | None, and its deletes can no longer harm an account |
| New app, signed out | Same as today, plus the `missing` list |
| New app, signed in | Uses the new routes |
| Web | Calls the API from its own server, so it can hold the session there |

Order of work. Each step can ship alone:

1. **Calendar safety.** Add the `missing` list and handle it on mobile. This is useful even if sync never ships.
2. **Identity.** Realm, `app_user`, guards, `GET` and `DELETE /v1/me`, the fence and the Keycloak job. Deletion ships before any data can be stored.
3. **Links.** `user_calendar`, attach, merge, the delete and retention guards.
4. **Records.** `sync_record`, `POST /v1/sync`, validators, quotas and metrics, in preprod only.
5. **Mobile,** behind a flag. It hides the sign-in option and never removes data.
6. **Web parity.**

If sync misbehaves, switch the flag off or answer 503. Every app keeps working from local data. All migrations only add tables or nullable columns.

**Contract.** Declare `payload` as a free-form object in OpenAPI. Put the zod schemas, the id hashing and its test vectors in one workspace package used by server, web and mobile. INFERRED: the validation pipe leaves the keys of an untyped object alone. Cover that with a test first.

**Tests worth writing:**

- concurrent pushes from several connections, as in section 2.4, plus wrong clocks
- the deletion race, as in section 2.3
- a delete and a retention run against a linked calendar
- a restore: go back, write, sync, and check that nothing is missed
- an erasure scan over every table, copied from Tasks: it fails when a new table holds personal data without a deletion rule
- recorded requests from current apps, replayed against the new server

## 13. What I could not check

- The live PostgreSQL version, disk space and connection use of the shared cluster.
- Whether PR 706 reached production after the image tags I read.
- How many calendars share a URL, and how many devices a student uses. The schema records neither.
- Performance on the real node. My numbers come from a laptop.
- Which Keycloak version runs today, beyond a runbook that mentions 26.8.2.

## What would change my mind

- **Towards Design B:** the server has to read personal events or checklists, for sharing, reminders or calendar export.
- **Towards a sync engine:** R02 finds one that needs no replication on the shared cluster and lets us keep our own write rules.
- **Towards merging field by field:** real users lose edits made to different fields of the same record on two offline devices. The wire format would allow it later.
- **Towards shared feeds across users:** a count shows that many rows point at the same URL.
- **Towards silent push:** the owner wants a widget or a tablet to update without being opened.
- **Towards a separate database first:** the cluster turns out to be on version 14, or short of disk or connections.

## Open questions

| # | Question | My default |
|---|---|---|
| 1 | Can the delete guard ship before PR 706 reaches production? | Not strictly needed, since no account exists yet. It must be live before the first sign-in. |
| 2 | Is the shared cluster on 14 or 18? | Ask the owner. Write the SQL for 14 so that both work. |
| 3 | Should TimeCalendar get its own cluster before launch? | Not required to start. Decide before opening sync in production. |
| 4 | When a signed-in user removes a calendar, how long do we keep it? | 30 days, if nobody opens it |
| 5 | Which copy wins when duplicates merge? | The first one attached, with its colour and alias |
| 6 | Do unused accounts expire? | Not in v1. Settle a period with the privacy work before launch. |
| 7 | How long do we keep tombstones? | 180 days, then a full download |
| 8 | Do we show a list of devices? | No screen in v1. Keep the table for support and version counts. |
| 9 | Do we need a data export? | No screen. Answer individual requests by hand, which one query covers. |
| 10 | How does checklist order merge? | Keep the integer. Two offline reorders may mix the order, but lose nothing. |
| 11 | Does the "last read" marker of Activity sync? | Not in v1 |

## Sources

All checked on 2026-12-23. Pages marked * were read through a summarising tool, so check the wording before quoting it.

- PostgreSQL versions: https://www.postgresql.org/support/versioning/ *
- PostgreSQL 14 snapshots and `xid8`: https://www.postgresql.org/docs/14/functions-info.html *
- PostgreSQL 14 sequences: https://www.postgresql.org/docs/14/functions-sequence.html *
- PostgreSQL 14 row locks: https://www.postgresql.org/docs/14/explicit-locking.html *
- DigitalOcean limits: https://docs.digitalocean.com/products/databases/postgresql/details/limits/ *
- DigitalOcean version policy: https://docs.digitalocean.com/products/databases/version-support-policy/ *
- DigitalOcean major upgrades: https://docs.digitalocean.com/products/databases/postgresql/how-to/upgrade-version/ *
- DigitalOcean pricing and plan changes: https://docs.digitalocean.com/products/databases/postgresql/details/pricing/ *
- Replicache strategies: https://doc.replicache.dev/strategies/overview * and https://doc.replicache.dev/strategies/per-space-version *
- WatermelonDB sync backend: https://watermelondb.dev/docs/Sync/Backend *
- PowerSync database setup: https://docs.powersync.com/installation/database-setup *
- Electric deployment: https://electric.ax/docs/guides/deployment *
- Apple background notifications: https://developer.apple.com/documentation/usernotifications/pushing-background-updates-to-your-app (page data read directly)
- Apple token revocation: https://developer.apple.com/documentation/signinwithapplerestapi/revoke-tokens (page data read directly)
- Apple account deletion: https://developer.apple.com/support/offering-account-deletion-in-your-app/ *
- App Review Guidelines 4.8 and 5.1.1(v): https://developer.apple.com/app-store/review/guidelines/ *
- Google Play account deletion: https://support.google.com/googleplay/android-developer/answer/13327111 *
- Firebase Android priority: https://firebase.google.com/docs/cloud-messaging/android-message-priority *
- Keycloak brokering and offline sessions: Context7 `/keycloak/keycloak`, from https://github.com/keycloak/keycloak/blob/main/docs/guides/securing-apps/identity-brokering.adoc and `docs/guides/server-admin/partials/managing-sessions/`
