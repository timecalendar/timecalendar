# R02. Buy versus build: sync engines, libraries and a small protocol of our own

Researcher lens: do not reinvent the wheel. Code read at `origin/main` 02f4ed27. All web, npm and GitHub
checks were made on **2026-12-23** unless a line says otherwise. Paths are relative to the repo;
`platform/`, `<sister-app>/` and `nest-shared/` are other repositories.

## Summary

1. **Recommendation: write a small push/pull protocol of our own on NestJS and Postgres.** Copy a published design; do not invent one.
2. No engine pays for itself at a few hundred records per user. 300 realistic records are 64 KB of JSON, 12.5 KB gzipped (measured).
3. Every option that passes our rules still leaves us to write the write endpoint, the conflict rules, the sign-in merge and the deletion. Those are the hard parts.
4. **PowerSync Open Edition** is the strongest real engine. It is Apache-2.0 since 2026-11-03 and should accept our Keycloak tokens as they are. It costs a replication slot on our shared Postgres, about 12 GiB of recommended production memory, and a second SQLite driver on mobile.
5. That second driver (`op-sqlite`) documents a build conflict with `use_frameworks`, which our iOS build must use for Firebase.
6. Ruled out by facts: Zero (no offline writes), ElectricSQL (reads only), InstantDB (closing 2027-08-31), RxDB on mobile (paid SQLite storage), Triplit, cr-sqlite and WatermelonDB (no recent releases), Jazz 2 and LiveStore (beta).
7. If we want a library on top of our own endpoints, the least bad is **TanStack DB with its offline package**. It is a release candidate and would replace our local stores. I would not start with it.
8. Sync must be additive: keep Drizzle, MMKV and zustand as they are for people without an account, and add an outbox beside them.
9. One store change is needed first: hidden events and exam overrides live in MMKV, so they cannot share a transaction with a SQLite outbox. Move them to SQLite.
10. A throwaway model of the protocol (about 110 lines of core logic) converged in 3,000 of 3,000 random runs with lost requests, lost replies and purged deletions.

## Recommendations, ranked by confidence

| # | Recommendation | Confidence |
| --- | --- | --- |
| 1 | Do not add a replication-based engine (PowerSync, Electric, Zero) to the shared Postgres cluster for this feature. | Very high |
| 2 | Build one push endpoint and one pull endpoint on the existing NestJS server, with a per-user revision counter, deletion markers and an opaque cursor. | High |
| 3 | Take the revision number while holding a lock on the user's account row. A plain sequence or an `updated_at` cursor silently skips records. | High |
| 4 | Leave the local stores in place. Anonymous use has no sync code running at all. | High |
| 5 | Move `hiddenEvents.set` and `examOverrides.set` from MMKV to SQLite before sync ships. | High |
| 6 | Resolve conflicts on the server: per field, last write received wins; deletion wins over edits. Same default as PowerSync documents. | Medium high (the conflict researcher owns the final rule) |
| 7 | Reuse `<sister-app>`'s sign-in code and `nest-shared`'s token check. Do not write either again. | High |
| 8 | Keep the wire format independent of any library, so that PowerSync or TanStack DB can be put on top later. | Medium high |
| 9 | Test the protocol with randomised runs (`fast-check`), since we own its correctness. | High |

## 1. What we are fitting an engine into (OBSERVED)

### Versions

| Part | Version | Where |
| --- | --- | --- |
| Expo SDK, React Native | ~58.1.0, 0.88.1 | `mobile/package.json:18`, `:47` |
| expo-sqlite, Drizzle | ~58.0.0 (locked 58.0.18), ^0.45.2 (locked 0.45.4) | `mobile/package.json:38`, `:17` |
| MMKV, Nitro modules | ^4.3.2, ^0.37.2 | `mobile/package.json:50-51` |
| TanStack Query (mobile, web) | ^5.101.0, ^5.108.7 | `mobile/package.json:13`, `web/package.json:44` |
| Web store | zustand ^5.1.0 `persist` over localStorage | `web/package.json:63` |
| Server | NestJS ^11.2.12, TypeORM ^0.3.31, pg ^8.23.1, `@lyrolab/nest-shared` ^2.13.1 | `server/package.json:59`, `:131`, `:119`, `:54` |

The Expo app targets iOS and Android only. Web is a separate TanStack Start app, so "React Native plus web" means two
different clients, not one code base.

### Local stores and what each one means for an engine

| Data | Mobile | Web | Consequence |
| --- | --- | --- | --- |
| Calendar list | SQLite `user_calendars`, key `id`, identity `token` (`mobile/src/db/schema.ts:101`) | zustand workspace, at most 12 (`web/src/modules/calendar/store/workspaceReducers.ts:16`) | Two devices can hold the same token under different ids |
| Subject overrides | SQLite `subject_overrides`, key `normalized_key`, has `updatedAt` (`schema.ts:349`) | same workspace, no `updatedAt` | Key is a course title, not a UUID |
| Personal events | SQLite `personal_events`, key `uid`, no `updatedAt` (`schema.ts:65`) | absent | No local timestamp to compare |
| Checklists | SQLite `checklist_items`, integer `order` renumbered on reorder, hard delete (`schema.ts:204-220`) | absent | A reorder rewrites many rows |
| Hidden events, exam overrides | MMKV JSON blobs (`mobile/src/storage/index.ts:47-48`) | exam overrides only (`workspacePersistence.ts:208`) | Outside SQLite transactions |
| Timetable events, activity log | SQLite caches of server data (`schema.ts:153`, `:261`) | `eventCache` | Must not be synced |

Three details decide a lot:

- **All reactive reads go through one seam** built on expo-sqlite's change listener (`mobile/src/db/index.ts:42-50`,
  `mobile/src/db/table-changes.ts:2`, `mobile/src/db/live-query.ts:4`). An engine that writes through another SQLite
  driver does not fire that listener (INFER), so screens would not refresh.
- **The OTA runtime version is a fingerprint** (`mobile/app.config.ts:189`). Any new native module needs a store build.
  Pure JavaScript additions can ship over the air.
- **The app already has the pieces of a retry queue**: `legacy_migration_report_outbox` with attempt count and next
  attempt (`schema.ts:33-43`), pending calendar deletes (`storage/index.ts:60`), notification dirty flags.

### Infrastructure

- The production database runs on a shared DigitalOcean cluster: **PostgreSQL 14, one node, 2 vCPU and 4 GB, shared by 21
  databases, about 29 GB**
  (`platform/docs/projects/<another-app>-argocd/research/production-readiness.md`, section 1, dated 2026-09-30).
- A 4 GiB node allows 97 backend connections ([limits](https://docs.digitalocean.com/products/databases/postgresql/details/limits/)).
- PostgreSQL 14 reached end of life on 2026-11-12, and DigitalOcean says it upgrades the remaining clusters from that date
  ([versions](https://docs.digitalocean.com/products/databases/postgresql/)). Could not check whether ours has moved.
- Cluster nodes run at "~40-100% mem"; "memory is tight on the busiest nodes"
  (`platform/kubernetes/clusters/do-fra1-cluster01/20-apps/observability/README.md:261`).
- The Keycloak module issues 5-minute access tokens with an `app` audience
  (`platform/terraform/modules/providers/keycloak/app-realm/main.tf:24`, `:138-142`).
- No sibling app uses a sync engine (searched). There is no in-house experience to lean on.

## 2. Does an engine pay for itself at this size?

**No.** I expected this to be closer.

### Measurements

I built a synthetic account of 300 records in French: 4 calendars, 40 subject overrides, 60 hidden events, 16 exam
flags, 80 personal events, 100 checklist items.

| Item | Raw | gzip |
| --- | ---: | ---: |
| The whole account, as one full download | 63,791 B | **12,546 B** |
| PowerSync web client, JavaScript only | 552,146 B | **163,918 B** |
| PowerSync web client, SQLite wasm (one variant is loaded) | 1.1 to 2.5 MB | not measured |

The JavaScript of the web engine is about 13 times larger than all the data it would sync. It can be loaded only for
signed-in users, which limits the harm, but it shows the scale mismatch.

Storage estimate (INFER, about 400 bytes per record with index): 120 KB per account, so 10,000 accounts take about 1.2 GB.

### What an engine removes, and what it does not

| Work | PowerSync | Client library over our API | Our own |
| --- | --- | --- | --- |
| Capture local changes | done | done | we write it |
| Persisted queue, order, retry | done | done | we write it (patterns exist in the app) |
| Incremental download with cursor | done | depends on library | we write it |
| Reactive local reads | done, in its own database | done, in its own store | already exists |
| **Write endpoint, validation, permissions** | **ours** | **ours** | ours |
| **Conflict rules** | **ours** | **ours** | ours |
| **Merge at first sign-in, duplicate calendars** | **ours** | **ours** | ours |
| **Sign-out choice, account deletion** | **ours** | **ours** | ours |
| Move existing SQLite, MMKV and localStorage data | ours, and larger | ours, and larger | two MMKV blobs only |
| Web parity screens | ours | ours | ours |
| New service to run | yes | no | no |

An engine removes the first three rows. For our volume those rows are the small part, because a full download is a
correct fallback for almost any problem. The engine then adds a store migration that the own protocol does not need.

### When an engine would start to pay

Any one of these would change the answer:

- tens of thousands of records per user, so that a full download is no longer cheap;
- live collaboration, or data shared between users with changing permissions;
- several Lyro Lab apps needing sync, so the service cost is spread;
- a decision to rebuild the local data layer anyway.

## 3. Gates

A candidate must pass all of these before its score matters.

- **G1** No paid subscription. **G2** Runs on our cluster against our Postgres. **G3** Accepts writes while offline.
- **G4** Works in React Native and in a browser. **G5** The sync part has a stable release from the last 12 months.

| Option | G1 | G2 | G3 | G4 | G5 | Verdict |
| --- | --- | --- | --- | --- | --- | --- |
| Own protocol | yes | yes | yes | yes | not applicable | **Shortlist** |
| PowerSync Open Edition | yes | yes | yes | yes | yes | **Shortlist** |
| TanStack DB + offline-transactions | yes | yes | yes | yes | partly: core is a release candidate | **Shortlist** |
| SignalDB | yes | yes | yes | yes | yes | Reserve: one maintainer |
| Legend-State v3 | yes | yes | yes | yes | no: v3 is a prerelease | Reserve |
| RxDB | **no on mobile** | yes | yes | yes | yes | Out |
| WatermelonDB | yes | yes | yes | yes | no: April 2025 | Out |
| TinyBase | yes | own sync server | yes | yes | yes | Out: poor fit |
| Yjs, Automerge | yes | own sync server | yes | not checked in full | yes | Out: wrong tool |
| Replicache | yes | yes | yes | React Native not checked | no: July 2025, maintenance mode | Out, but copy its design |
| Zero | yes | yes | **no** | yes | yes | Out |
| ElectricSQL | yes | yes | **reads only** | yes | yes | Out |
| Jazz 2 | yes | yes | yes | yes | no: beta | Out |
| LiveStore | yes | not checked | yes | yes | no: beta | Out |
| Triplit | AGPL server | yes | yes | yes | no | Out |
| InstantDB | service closing | not checked | yes | yes | no | Out |
| Turso sync, libSQL | cloud service | **dev server only** | yes | yes | yes | Out |
| cr-sqlite | yes | own server | yes | not checked | no: January 2024 | Out |
| sqlite-sync | yes | **needs a Postgres extension** | yes | yes | yes | Out |
| Convex | yes | own backend | not documented on the page read | yes | yes | Out |
| Couchbase Lite | **enterprise product** | own database | yes | yes | yes | Out |
| Firestore, Supabase Cloud, Dexie Cloud | hosted | **no** | varies | varies | yes | Out by owner rule |
| CloudKit, iCloud key-value, Drive appData | yes | not applicable | yes | **one vendor each** | yes | Out |
| TanStack Query persisted mutations | yes | yes | yes | yes | yes | Part, not a solution |

## 4. Scored matrix

Scores run from 0 to 5 and are **my judgement**, based on the evidence in section 6. Weights: fit with our stores 3,
light server operations 3, little left to write 2, anonymous use then adoption 2, exit cost 2, project health 2, client
weight 1. Maximum 75.

| Option | Stores x3 | Ops x3 | Left x2 | Anon x2 | Exit x2 | Health x2 | Weight x1 | Total |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| **Own protocol on NestJS** | 5 | 5 | 2 | 5 | 5 | 3 | 5 | **65** |
| RxDB (fails G1 on mobile) | 1 | 5 | 3 | 4 | 3 | 5 | 2 | 50 |
| Legend-State v3 (fails G5) | 2 | 5 | 3 | 4 | 3 | 2 | 4 | 49 |
| **TanStack DB + offline** | 2 | 5 | 2 | 3 | 3 | 3 | 3 | **46** |
| SignalDB | 2 | 5 | 3 | 3 | 3 | 1 | 4 | 45 |
| Yjs (own server) | 1 | 3 | 2 | 4 | 2 | 5 | 4 | 42 |
| TinyBase | 2 | 3 | 2 | 3 | 3 | 3 | 4 | 41 |
| **PowerSync Open Edition** | 2 | 1 | 3 | 4 | 3 | 5 | 1 | **40** |
| WatermelonDB (fails G5) | 1 | 5 | 3 | 4 | 2 | 1 | 1 | 39 |
| Jazz 2 (fails G5) | 1 | 2 | 4 | 5 | 1 | 1 | 3 | 34 |

How sturdy is this?

- Give "own protocol" zero for work left and one for health: it drops to 57 and still leads.
- Remove the store-fit column: 50 for our own, 47 for RxDB, 34 for PowerSync.
- Count operations once instead of three times: 55 for our own, 40 for RxDB, 38 for PowerSync.
- Places two to nine sit within 11 points. **Do not read anything into their order.** PowerSync is shortlisted above
  its score because it is the only gate-passing option that removes the whole download side.

## 5. The shortlist

### 5.1 First choice: a small protocol of our own on NestJS

**Shape.** Two endpoints and three tables.

```
POST /v1/sync/push   { deviceId, mutations: [{ n, op, type, id, data }] }  ->  { lastMutation }
GET  /v1/sync/pull?cursor=...                                              ->  { reset, rows, cursor, more }

sync_account (user_id PK, rev, floor)
sync_device  (user_id, device_id, last_mutation)          PK (user_id, device_id)
sync_record  (user_id, type, id, data jsonb, deleted, rev) PK (user_id, type, id), index (user_id, rev)
```

**Each rule, and who already does it**

| Rule | Published precedent |
| --- | --- |
| Opaque cursor; the server may answer "start again" and the client does a full download | Google Calendar: 410 means wipe and full sync ([guide](https://developers.google.com/workspace/calendar/api/guides/sync)). Microsoft Graph: 410 Gone resets delta queries ([guide](https://learn.microsoft.com/en-us/graph/delta-query-overview)). CloudKit: opaque change tokens ([docs](https://developer.apple.com/documentation/cloudkit/ckfetchrecordzonechangesoperation)) |
| One increasing version per user, stamped on each changed row, deletions kept as markers | Replicache global and per-space version strategies ([docs](https://doc.replicache.dev/strategies/global-version)) |
| Numbered mutations per device; the server skips those it has seen | Replicache `lastMutationID` ([docs](https://doc.replicache.dev/strategies/row-version)) |
| Push is one transaction | WatermelonDB: "The push endpoint MUST be fully transactional" ([docs](https://watermelondb.dev/docs/Sync/Backend)) |
| Never trust the phone's clock | WatermelonDB: "you can never trust local timestamps" (same page) |
| Conflicts settled by our backend, last write received wins per field, deletion wins | PowerSync's documented default ([docs](https://docs.powersync.com/handling-writes/handling-update-conflicts.md)) |

**Why the lock matters.** Two pushes for one user can overlap: the first takes revision 5, the second takes 6 and
commits first. Another device pulls, stores cursor 6, and never sees 5. `SELECT ... FOR UPDATE` on `sync_account` makes
the second wait. Replicache warns that a global lock limits throughput; ours is per user, so only a person's own
devices queue behind each other.

**What I tested.** An in-memory model (appendix) with three devices, offline data before sign-in, 15% lost requests,
15% lost replies, multi-page pulls and random purges of deletion markers. 3,000 random runs per case.

| Case | Result |
| --- | --- |
| Protocol as designed | 0 diverged, 0 partial records, 0 vanished edits |
| Markers purged without a "start again" answer | 2,819 runs diverged |
| Edit allowed to revive a deleted record | 0 diverged, but 2,174 runs left a partial record |
| Pull ignores the local queue | 0 diverged, but 11 runs hid a waiting new record from its own device |
| Cursor from a plain sequence, overlapping commits (separate small simulation) | 2,741 runs skipped a row |

Limits: it is a model, not Postgres, NestJS or a phone. It shows that the rules fit together, not that an implementation
is correct. The fourth row also shows that convergence alone is too weak a test; check visible behaviour too.

**What we would write**

- Server: a `sync` module with the two endpoints, three TypeORM entities, one validator per record type, a job that
  purges old markers, and deletion of an account's data.
- Mobile: an outbox table and a small sync module. Each repository write adds its outbox row in the same transaction.
- Web: the same logic over the zustand store. Records and outbox stay in the one persisted object, so a write is one
  localStorage write. Only one tab should sync at a time (Web Locks is the browser built-in; not researched further).
- A shared, pure TypeScript merge function tested once and used by both clients, if the workspace allows it.

**What remains ours to operate.** Nothing new to deploy: same pods, same database, same backups. We watch push errors,
the rate of full downloads and the age of the oldest unsent change. We own every bug.

**When to sync.** App start, return to foreground, network back, a few seconds after a write, and manual refresh. That
covers "no real-time". `expo-background-task` is optional: its minimum interval is 15 minutes and the system decides
([docs](https://docs.expo.dev/versions/latest/sdk/background-task/)).

**Exit cost.** Low. The data is plain rows in our Postgres, and the local stores never changed.

### 5.2 Second: PowerSync Open Edition, self-hosted

**What it gives.** A mature engine for exactly this shape: local SQLite, queued writes sent to our own API, partial sync
per user, resumable downloads. React Native and web SDKs are listed as generally available, as are Open Edition and
Postgres bucket storage ([status](https://docs.powersync.com/resources/feature-status.md)).

| Question | Finding |
| --- | --- |
| Version and pace | Service 1.32.2 (2026-12-18, 23 stable releases in six months); React Native SDK 2.4.4 (2026-12-09, 20 releases) |
| Licence | Service moved from FSL to Apache-2.0 on 2026-11-03 ([notice](https://powersync.com/blog/new-open-era-for-powersync), [LICENSE](https://raw.githubusercontent.com/powersync-ja/powersync-service/main/LICENSE)) |
| Company | JourneyApps, in business for more than ten years ([company](https://powersync.com/company)) |
| Server size | Production guidance: two API processes at 1 vCPU and 2 GiB, plus replication at 2 vCPU and 4 GiB with two recommended for failover, plus a compaction job and bucket storage. Test size: one container, 1 vCPU and 512 MiB ([deployment](https://docs.powersync.com/maintenance-ops/self-hosting/deployment-architecture.md)) |
| Source database | Logical replication, a role with REPLICATION, a publication, one slot, and a second slot during rule changes ([maintenance](https://docs.powersync.com/configuration/source-db/postgres-maintenance.md)) |
| Sign-in | Checks tokens through a JWKS address, `sub` is the user, lifetime at most 24 h ([auth](https://docs.powersync.com/configuration/auth/custom.md)). Our Keycloak tokens should work as they are (INFER) |
| Writes | The client calls an upload function that **we** write, against an endpoint that **we** write ([docs](https://docs.powersync.com/handling-writes/writing-client-changes.md)) |
| Conflicts | Decided in our endpoint |
| Before sign-in | Documented: local-only tables, then copy the rows to synced tables in one transaction ([docs](https://docs.powersync.com/client-sdks/advanced/local-only-usage.md)) |
| Existing tables | Default storage is its own JSON tables with views. "Raw tables" keep native tables, but we write the mappings and triggers ([docs](https://docs.powersync.com/client-sdks/advanced/raw-tables.md)). Every synced table needs a text `id` column |

**Four problems specific to us**

1. **The replication slot is a shared risk.** An abandoned slot keeps write-ahead log until the disk fills. Our cluster
   holds 21 databases on one node, so a broken sync service could take down other products. This is my main objection.
2. **The mobile driver clashes with our build.** The React Native SDK needs `op-sqlite` `>=17.1.0 <19.0.0`; the latest is
   19.0.8. Its install page says `use_frameworks`, naming React Native Firebase, "will break the compilation process and
   force the compilation to use the embedded sqlite on iOS", and lists expo-sqlite and expo-updates among known clashes
   ([install](https://op-engineering.github.io/op-sqlite/docs/installation)). `mobile/app.config.ts:376-383` says
   `useFrameworks: "dynamic"` is mandatory for our Firebase version. Workarounds are documented; I did not try a build.
3. **A trap at sign-in.** Turning a local-only table into a synced one deletes its data (same local-only page). It is
   avoidable, but the penalty is a student's only copy.
4. **DigitalOcean is not covered** on its Postgres setup page. `doadmin` has the Replication attribute in DigitalOcean's
   docs ([privileges](https://docs.digitalocean.com/products/databases/postgresql/how-to/modify-user-privileges/)), so it
   looks possible. I found no official statement on `wal_level` for a cluster acting as publisher.

**What we would write.** Upload endpoint, conflict rules, publication and sync rules, client schema, move of
all local data into PowerSync's database, a replacement for our live-query seam, sign-in copy, deletion.

**What remains ours to operate.** Two or more extra processes, bucket storage, slot lag alerts, compaction, upgrades, and
full re-download by every client if the slot is lost. Give it a Postgres of its own if ever adopted;
`platform/terraform/envs/infra/tasks-database.tf` and `<sister-app>-database.tf` show two apps that already have one, at extra cost.

**Exit cost.** Medium. Server data stays in our tables; the mobile database would have to be moved back.

### 5.3 Third: a client library over our own endpoints (TanStack DB)

This is option 5.1 with the client half replaced. The server work is identical.

**What it gives.** Reactive collections and optimistic writes, plus an offline package with a persisted queue, one
transaction at a time, an idempotency key per transaction, retry with backoff, and one leader tab on the web
([offline README](https://raw.githubusercontent.com/TanStack/db/main/packages/offline-transactions/README.md)). A custom
collection can store a resume cursor (Context7, `/tanstack/db`, custom adapter guide).

**Health.** Same family as the TanStack Query we already use; 2.6 million weekly npm downloads for the core. The core is
at 1.0.0-rc.1.10 (2026-12-16), release candidate since 2026-10-29
([PR 2171](https://github.com/TanStack/db/pull/2171)); offline-transactions is at 1.2.1.

**Problems today**

- The Expo SQLite persistence package accepts expo-sqlite `^55.0.10 || ^57.0.0`. **It excludes our SDK 58.**
- It keeps rows in its own tables, so our Drizzle tables would have to move into it.
- offline-transactions needs NetInfo, a native module we do not have (a custom detector is possible), and a custom
  storage adapter in React Native.
- It has no download protocol and no merge rules. Our cursor and conflict logic stay ours.
- Web cost: 84.5 KB gzipped for a minimal import including the offline package.

**What we would write.** The whole server from 5.1, the sync adapter, storage adapters, and the move of all local data.
**What remains ours to operate.** As 5.1. **Exit cost.** Medium: every screen would read through its collections.

**The alternative in this slot: SignalDB.** On paper it fits better. We supply `pull` and `push`; it keeps the queue,
replays local changes over fresh server data, and has a documented expo-sqlite adapter
([sync](https://signaldb.js.org/sync/), [React Native](https://signaldb.js.org/guides/react-native/)). But it has 694
stars, 511 weekly downloads of its sync package, and one person behind almost all human commits. Read its sync code for
ideas; do not depend on it.

## 6. Survey of every option

npm data is "latest version, date, stable releases in the last six months".

### Engines that replicate from Postgres

**ElectricSQL.** Client 1.5.28 (2026-09-09, 7 releases), Apache-2.0 engine. The team joined Neon, part of Databricks, on
2026-08-11 ([Neon](https://neon.com/blog/electric-joins-neon)); a secondary source says Electric Cloud is winding down.
It only handles reads: "Electric does not do write-path sync"
([docs](https://electric-sql.com/docs/guides/writes.md)). It has a DigitalOcean guide
([docs](https://electric.ax/docs/sync/integrations/digital-ocean.md)), which suggests logical replication works there.
We would run a service with a slot and still build the queue and writes.

**Zero.** 1.13.0 (2026-12-11, 13 releases), generally available since March 2026
([status](https://zero.rocicorp.dev/docs/status)), with an expo-sqlite adapter. Its docs say
"Zero does not support offline writes" ([docs](https://zero.rocicorp.dev/docs/offline)). That ends it for an app used in
lecture halls with no signal.

### Client libraries that talk to our own API

**RxDB.** 17.7.2 (2026-12-15), Apache-2.0 core, 23,468 stars. Its replication protocol is the best documented of the
group: pull and push handlers, a checkpoint, deletion flags, a client conflict handler
([docs](https://rxdb.info/replication.html)). The free SQLite storage is a trial, "not made for production", without
indexes ([docs](https://rxdb.info/rx-storage-sqlite.html)). Production SQLite is in Premium at $99 a month billed yearly
([pricing](https://rxdb.info/premium/)). The free tier also stops at 13 open collections. Web: 96 KB gzipped with Dexie.

**WatermelonDB.** 0.28.0 (2025-04-07, no release in six months), MIT. Clear push and pull contract, worth reading. Needs
its own native database and a decorator plugin, and would replace Drizzle.

**Legend-State.** Stable is 2.1.15 from 2024-08-30. The sync engine we would want is v3, still `next`
(3.0.0-next.2, 2026-12-18). It persists to MMKV and expo-sqlite's key-value store and supports `changesSince` and
soft deletes ([docs](https://legendapp.com/open-source/state/v3/sync/persist-sync/)). It brings its own observable store.
36 KB gzipped.

**Replicache.** 15.3.0 (2025-07-02). Now free and open source but in **maintenance mode**, with users pointed to Zero
([site](https://replicache.dev/)). Do not adopt it. Its backend strategy pages are the best free design guide I found.

**TanStack Query persisted mutations.** Already installed. It can persist and resume paused mutations
([docs](https://tanstack.com/query/latest/docs/framework/react/plugins/persistQueryClient)), but it needs default
mutation functions registered at start, stores the client as one blob, and is not atomic with SQLite (INFER). A crash
between the local write and the persisted mutation loses the change. Use Query to schedule the sync call, not as the queue.

**Dexie Cloud, Remult, Evolu.** Dexie is browser-only storage with a hosted service. Remult is a CRUD framework that
would replace our API layer. Evolu 8.30 is end-to-end encrypted by default
([docs](https://www.evolu.dev/docs)), against the owner's rule.

### Engines that bring their own backend

**InstantDB.** Banner on the official site: "Instant is sunsetting. Services will continue until August 31st, 2027"
([site](https://www.instantdb.com/)). Out.

**Convex.** 1.52.0. Its backend can be self-hosted ([docs](https://docs.convex.dev/self-hosting)) under FSL, but it is a
whole new backend next to NestJS.

**Triplit.** 1.0.50 (2025-07-31), AGPL-3.0, last commit on the default branch 2025-09-11. Out.

**Jazz.** 2.0.0-beta.11 (2026-12-17). Its guest-first accounts are the closest match to our "account later" flow. It is
beta, stores data in its own SQLite files on the server
([own server](https://jazz.tools/docs/setup/deployment/own-server.md)), and would sit beside our Postgres. Revisit in a year.

**LiveStore.** 0.5.1 (2026-11-23). Officially beta and "not yet ready for all production scenarios"
([status](https://docs.livestore.dev/evaluation/state-of-the-project/)). Its Expo adapter wants expo-sqlite ^16.

**Supabase.** Self-hosting is possible, but Supabase has no offline store or queue of its own, so it does not solve this
problem (INFER from its docs). It would duplicate NestJS and Keycloak.

**Couchbase Lite.** The old React Native package is deprecated in favour of `@couchbase/couchbase-lite-react-native` 1.1.2
(2026-12-07), described as for the enterprise edition
([repository](https://github.com/Couchbase-Ecosystem/cbl-reactnative)). Needs Couchbase Server and a sync gateway.

### SQLite-level replication

**Turso sync, libSQL embedded replicas.** expo-sqlite **removed libSQL support in SDK 58**: `syncLibSQL()` is gone and
`useLibSQL` has no effect ([changelog, 58.0.0](https://raw.githubusercontent.com/expo/expo/main/packages/expo-sqlite/CHANGELOG.md)).
Older articles that recommend it no longer apply. Turso's own React Native package is a separate native module (360 MB
unpacked), and the local sync server is "for development and testing"
([docs](https://docs.turso.tech/sync/local-sync-server)).

**cr-sqlite.** Last npm release 2024-01-17. Good idea, not maintained as a product.

**sqlite-sync (SQLite AI).** 1.2.4, Apache-2.0, with an Expo package. The closest thing to "add sync to existing SQLite
tables". It needs its extension installed **inside Postgres**, by Docker image or by copying files to the server
([quick start](https://raw.githubusercontent.com/sqliteai/sqlite-sync/main/docs/postgresql/quickstarts/postgres.md)). A
managed cluster gives no file access, so we would have to run our own Postgres.

**expo-sqlite session extension.** Available since 15.2.0: records changes and produces binary changesets. Postgres
cannot apply them, so it does not help with a NestJS server (INFER).

### CRDT libraries

**Yjs** 13.6.33, **Automerge** 3.6.0, **TinyBase** 10.1.0. All healthy. They solve merging of concurrent edits inside
shared documents and lists. Our records are small, belong to one person and are rarely edited on two devices at once. With a
server that decides the order, per-field last write wins gives the same result with plain rows. TinyBase is the most
practical: a mergeable store with timestamps and an expo-sqlite persister, 11 KB gzipped
([docs](https://tinybase.org/guides/synchronization/using-a-mergeablestore/)). It would still need its own sync server.
Reconsider Yjs only if students get long shared notes.

### Platform stores

**CloudKit** and **iCloud key-value store** cover Apple devices; **Google Drive appData** needs a Google account
([docs](https://developers.google.com/workspace/drive/api/guides/appdata)). None covers iPhone, Android and a browser with
one store, and none works for email accounts. Apple also warns against personal information in the key-value store
([docs](https://developer.apple.com/documentation/foundation/nsubiquitouskeyvaluestore)). Two or three partial systems
would cost more than one server.

**Expo.** Expo ships no sync engine. Its local-first guide lists third-party tools
([guide](https://docs.expo.dev/guides/local-first/)), several of which are ruled out above.

### What paid hosting would have given us (out by owner rule)

| Service | What we would have gained | Cost seen |
| --- | --- | --- |
| PowerSync Cloud | No service to run. The slot on our Postgres and the upload endpoint would remain | Free tier stops after one week of inactivity; Pro from $49 a month ([pricing](https://www.powersync.com/pricing)) |
| Firestore | No sync server at all. Offline by default on phones, opt-in on web ([docs](https://firebase.google.com/docs/firestore/manage-data/enable-offline)) | Free daily quota of 50,000 reads and 20,000 writes ([quotas](https://firebase.google.com/docs/firestore/quotas)), then usage-based. Data leaves our Postgres and sign-in must be bridged to Firebase |
| RxDB Premium | Production SQLite storage and a finished client protocol | $1,188 a year |

Even with a budget, my first choice would stay the same. None of these removes sign-in merge, web parity or deletion.

## 7. Small libraries for the home-made protocol

Aim: write only the merge rules and the glue.

### Already in the project

| Need | Use |
| --- | --- |
| Local storage and transactions | expo-sqlite and Drizzle; zustand `persist` on web |
| Ids | `expo-crypto` `randomUUID`; `crypto.randomUUID` on web |
| Network and foreground triggers, retry with backoff | `expo-network` and TanStack Query |
| Payload validation | `zod` on clients, `class-validator` on the server |
| Typed API client | the generated clients in `openapi/` |
| Token check on the server | `nest-shared/src/auth` (JWT strategy, guard, `current-user` and `public` decorators) |
| Purge job | BullMQ through `nest-shared` |

### Worth adding

| Library | Version, licence | Why | Native build? | Web gzip |
| --- | --- | --- | --- | ---: |
| `expo-auth-session` | 58.0.21 | Sign-in through the system browser. Copy `<sister-app>/packages/mobile/src/features/auth/session/oidc.ts` (129 lines) | probably not: `expo-web-browser` is already installed (`mobile/package.json:43`); confirm with the fingerprint | n/a |
| `expo-secure-store` | 58.0.4 | Refresh token storage | yes | n/a |
| `oidc-client-ts` (with `react-oidc-context`) | 3.5.0 (3.3.1) | Web sign-in and renewal | no | 17.9 KB |
| `fractional-indexing` | 4.0.0, CC0 | Checklist order as a string, so moving one item changes one row | no | 1.3 KB |
| `fast-check` (dev only) | 5.0.1 | Random convergence tests | no | 0 |
| `@nestjs/throttler` | 6.8.0 | Limit push and pull per user; no throttler exists in the server today | no | n/a |

Not needed at first: `idb-keyval` (0.8 KB, only if localStorage gets tight), `expo-background-task`, `uuidv7`, `ulid`,
`p-retry`, `immer`. Avoid the npm package called `synckit`: it is unrelated to data sync.

The secure store and any other native addition need one store release. Put them in a build **before** the sync feature,
so that the sync code itself can ship and be corrected over the air.

### Copy the design, not the package

- Replicache backend strategies: versions, deletions, mutation numbers.
- WatermelonDB backend page: a checklist of rules for push and pull.
- PowerSync conflict page: default rules and when to deviate.
- SignalDB `sync()` source: replay of local changes over fresh server data.

## 8. Traps in our data that no engine solves

1. **Same calendar, two ids.** `user_calendars.id` is the key but `token` is the identity (`schema.ts:87-92`). Two devices
   that added the same token would create two entries. Use the token, or a value derived from it, as the sync id.
2. **Natural keys come back.** A subject override deleted and created again has the same key. The server must allow
   "create" to revive a marker, but never "update". The model covers this.
3. **Edits to a purged record.** Once a marker is purged, the server cannot tell an edit to a deleted record from an edit
   to an unknown one. Treat both as deleted. The control case shows partial records otherwise.
4. **MMKV is outside the transaction.** For hidden events and exam overrides, a crash between the MMKV write and the
   outbox write loses the sync of that change. Hence recommendation 5.
5. **Hidden sets are stored as one blob.** Synced as a blob, two devices would overwrite each other. Sync one record per
   hidden event.
6. **`updatedAt` is not everywhere.** Only subject overrides carry a dependable one on mobile, and web carries none.
   Ordering by arrival at the server avoids needing it. The comment at `schema.ts:345-346` expects a client-clock merge;
   update it if this design is chosen.

## 9. Observed, inferred, not checked

**Observed.** Everything with a path or URL. Bundle sizes were measured with esbuild 0.25.9, minified, React excluded,
minimal imports. Real builds may differ. Weekly downloads are for the week ending 2026-12-21.

**Inferred.** Marked INFER above. Also: Keycloak tokens accepted by PowerSync without changes, and expo-sqlite's change
listener not seeing writes from another driver.

**Could not check**

- Whether the shared cluster is still on PostgreSQL 14, and its real disk and connection headroom (no cluster access).
- Whether `wal_level` is `logical` there.
- Whether op-sqlite builds beside expo-sqlite, expo-updates and Firebase in our app. No build was tried.
- Real record counts per student. "A few hundred" is the brief's figure.
- Pages that failed to load: Electric's own post on joining Databricks, InstantDB's closing essay, DigitalOcean's
  PostgreSQL 14 end-of-life page, PowerSync's release feed. I used the other sources cited.

## What would change my mind

- **Real accounts are far larger than thought**, for example a 95th percentile above 5,000 records.
- **Real-time or sharing comes back into scope.** Then compare PowerSync again, on its own Postgres.
- **A second Lyro Lab app needs the same sync.** Then first consider moving our module into `nest-shared` and
  `mobile-shared`, and only after that an engine.
- **TanStack DB reaches a stable 1.0 that supports our Expo SDK** and web needs a new data layer anyway for parity.
- **A Postgres prototype of the protocol fails its random tests** in ways that need more than small fixes.

## Open questions

| # | Question | My default |
| --- | --- | --- |
| 1 | One generic `sync_record` table with JSON, or one table per type? | One generic table with a strict validator per type. The server does not query inside these records today |
| 2 | How long to keep deletion markers? | 180 days, then a full download for devices that were away longer |
| 3 | On first sign-in, if the account and the phone both have a value for the same key? | Keep the account's value, add everything that is only on the phone. The conflict researcher should confirm |
| 4 | Record changes in repositories or with SQLite triggers? | In repositories, in the same transaction, behind the `@/db` seam. Triggers if review finds writes that bypass it |
| 5 | Which web store for the outbox? | The existing persisted zustand object. Move only `eventCache` to IndexedDB if space becomes a problem |
| 6 | Shared package or copied code for the merge function? | Shared package if the mobile workspace setup allows it; otherwise one copy per client with the same test vectors |
| 7 | Should the calendar list sync the raw `token`? | Yes. It is needed to fetch the timetable. Treat it as a secret in logs and exports |
| 8 | Do we need a time-boxed PowerSync trial before deciding? | No. The slot risk and the store migration decide it without a trial |

## Appendix: the protocol model

Throwaway JavaScript, kept here because section 5.1 relies on it. It is not production code. `noFloor`, `updateRevives`
and `ignoreOutboxOnPull` exist only to break it on purpose. The test driver is not included.

### Server

```js
// Per-user record store. In Postgres: table sync_record + table sync_account(rev) locked FOR UPDATE in push.
export class Server {
  constructor(opts = {}) {
    this.opts = opts
    this.rev = 0
    this.floor = 0 // oldest cursor that can still be answered incrementally
    this.rows = new Map() // "type:id" -> {type,id,data,deleted,rev}
    this.seen = new Map() // deviceId -> last mutation number applied
    this.uncommitted = []
  }
  push(deviceId, mutations) {
    let last = this.seen.get(deviceId) ?? 0
    for (const m of mutations) {
      if (m.n <= last) continue // replay after a lost response
      this.apply(m)
      last = m.n
    }
    this.seen.set(deviceId, last)
    return { lastMutation: last }
  }
  apply(m) {
    const key = `${m.type}:${m.id}`
    const row = this.rows.get(key)
    const live = row && !row.deleted
    if (m.op === "delete") {
      if (live) this.write(key, { type: m.type, id: m.id, data: null, deleted: true })
    } else if (m.op === "create") {
      this.write(key, { type: m.type, id: m.id, data: live ? { ...row.data, ...m.data } : m.data, deleted: false })
    } else if (m.op === "adopt") {
      if (!live) this.write(key, { type: m.type, id: m.id, data: m.data, deleted: false })
    } else if (live || this.opts.updateRevives) {
      this.write(key, { type: m.type, id: m.id, data: { ...(row?.data ?? {}), ...m.data }, deleted: false })
    }
  }
  write(key, row) {
    this.rows.set(key, { ...row, rev: ++this.rev })
  }
  pull(cursor, limit = 50) {
    const reset = cursor === null || cursor < this.floor
    const from = reset ? 0 : cursor
    const page = [...this.rows.values()].filter((r) => r.rev > from && !(reset && r.deleted)).sort((a, b) => a.rev - b.rev)
    const rows = page.slice(0, limit)
    const more = page.length > limit
    return { reset, rows, cursor: more ? rows.at(-1).rev : this.rev, more }
  }
  purgeTombstones() {
    for (const [k, r] of this.rows) if (r.deleted) { if (!this.opts.noFloor) this.floor = Math.max(this.floor, r.rev); this.rows.delete(k) }
  }
}
```

### Client

```js
// Local tables + outbox. In the app: both live in the same SQLite file and every write is one transaction.
export class Client {
  constructor(id, opts = {}) {
    this.id = id
    this.opts = opts
    this.rows = new Map()
    this.outbox = []
    this.n = 0
    this.cursor = null
  }
  enqueue(op, type, id, data) {
    this.outbox.push({ n: ++this.n, op, type, id, data })
  }
  save(type, id, data) {
    const key = `${type}:${id}`
    const old = this.rows.get(key)
    this.rows.set(key, { ...(old ?? {}), ...data })
    this.enqueue(old ? "update" : "create", type, id, data)
  }
  remove(type, id) {
    if (this.rows.delete(`${type}:${id}`)) this.enqueue("delete", type, id)
  }
  signIn() {
    this.outbox = []
    for (const [key, data] of this.rows) this.enqueue("adopt", ...split(key), data)
  }
  sync(server, net) {
    if (this.outbox.length) {
      const batch = this.outbox.slice(0, 20)
      const res = net(() => server.push(this.id, batch))
      this.outbox = this.outbox.filter((m) => m.n > res.lastMutation)
    }
    let first = this.cursor
    let seen = null
    for (;;) {
      const res = net(() => server.pull(first))
      if (res.reset && !seen) seen = new Set()
      for (const r of res.rows) { seen?.add(`${r.type}:${r.id}`); this.merge(r) }
      first = res.cursor
      if (!res.more) break
    }
    if (seen) for (const key of [...this.rows.keys()]) if (!seen.has(key) && !this.pending(key).some((m) => m.op !== "update")) this.rows.delete(key)
    this.cursor = first
  }
  pending(key) {
    return this.opts.ignoreOutboxOnPull ? [] : this.outbox.filter((m) => `${m.type}:${m.id}` === key)
  }
  merge(r) {
    const key = `${r.type}:${r.id}`
    let data = r.deleted ? null : r.data
    for (const m of this.pending(key)) {
      if (m.op === "delete") data = null
      else if (m.op === "adopt") data = data ?? m.data
      else if (m.op === "create") data = { ...(data ?? {}), ...m.data }
      else if (data) data = { ...data, ...m.data }
    }
    if (data) this.rows.set(key, data)
    else this.rows.delete(key)
  }
}
const split = (key) => { const i = key.indexOf(":"); return [key.slice(0, i), key.slice(i + 1)] }
```
