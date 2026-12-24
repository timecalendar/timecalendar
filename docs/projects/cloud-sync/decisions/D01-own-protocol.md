---
kind: decision
id: D01
status: approved
traces-to: [P01, P02, P06, P09]
---

# D01: A small sync protocol of our own, on the existing API and Postgres

## Context and evidence

Sync carries five kinds of small text records for one person on two or three devices: typically a few
hundred records, 42 kB on the first download and about 0.5 MB stored per student
([X01](../research/X01-protocol-spike.md)). There is no sharing between people and no live update.
The backend is NestJS with TypeORM and Postgres. The phone stores its data in SQLite through Drizzle.

- The pattern used by mature products for this shape is the same everywhere: a local database, a
  saved queue of changes, a counter from the server, and deletion markers
  ([R01](../research/R01-idiomatic-sync.md)). We follow it and invent nothing.
- A prototype of about 350 lines ran on real Postgres and SQLite: 6,593 random scripts without a
  restore gave no failure ([X01](../research/X01-protocol-spike.md)).
- A design built on an engine was written by a separate author, whose own verdict is that the engine
  loses: it saves 300 to 440 lines and costs 410 to 700, because conflicts, first sign-in and
  deletion stay ours ([C04](../research/C04-design-existing-engine.md)).
- The owner allows a new service only if we host it ourselves, with no new subscription.

## Choice

**One endpoint, `POST /v1/sync`, sends waiting changes and returns what changed since the last
answer.** It lives in the existing NestJS server.

- **One generic table, `sync_record`,** keyed by account, kind and record id, with the fields in a
  JSON column. Each kind has a definition in code: its fields, limits and checks. Calendars also have
  a typed link table with a real foreign key ([D05](D05-calendars.md)).
- **One counter per account**, taken while the account row is locked (`SELECT ... FOR UPDATE`). Every
  changed record receives the next value. The lock makes the counter a safe cursor: no reader can see
  value 8 while value 7 is still being written.
- **Records and cursor always belong together.** They are read while the account row is locked, in `READ COMMITTED`.
  `REPEATABLE READ` must not be used with this lock: Postgres refuses the second of two devices that wait for the same
  row. A request with nothing to send and nothing new reads the account row alone, without a lock. Answers come in
  pages with a limit in bytes.
- **Deletions are markers**, kept as long as the account exists. Their text is blanked after 30 days.
- **An absent record never means "deleted".** Only a marker deletes.
- **Repeating a request is safe.** The server remembers what it accepted and returns the first result
  with the record as it is now.
- **Checks are per field.** A value that is too long or malformed is refused alone. It stays on the
  device and nothing else is held back.
- The request and answer formats are part of the OpenAPI document. Both apps use the generated client.

## Options considered

| Option | Why not |
| --- | --- |
| **PowerSync, self-hosted** | The strongest engine for our stack. It adds a service, a replication user on a shared database cluster and a native module on the save path. Upload, conflicts, deletion and first sign-in are still ours to write ([C04](../research/C04-design-existing-engine.md)) |
| **ElectricSQL** | Reads only. Writes, the hard half, stay ours. Same extra service |
| **Zero, Jazz, InstantDB, Convex, Triplit** | Zero does not write offline. Jazz 2 is in beta. InstantDB closes in August 2027. Convex replaces our backend. Triplit has had no release since July 2025 ([R02](../research/R02-engines.md)) |
| **CouchDB and PouchDB** | Proven offline replication. Conflicts are settled per whole document, so one of two edits to an event is dropped. It does not reuse the phone's existing SQLite tables, and needs a second database server ([A04](../research/A04-attack-independent.md)) |
| **Firebase Firestore** | Already have Firebase for push. It would put student content in a second database with its own rules, billing and access model |
| **CloudKit and Google Drive** | Free and private, but nothing crosses between iPhone, Android and web |
| **CRDT library (Yjs, Automerge)** | Solves several people typing in one text. One student on two devices does not have that problem |
| **One document per account** | Simplest. A lost answer or an edit on two devices drops a whole block of changes. Tested as a variant in X01 |
| **One table per kind on the server** | Five times the server code for the same merge. The kinds are already checked by their definitions |

## Tradeoffs and consequences

- We own a protocol. The risk is a rare case where devices stop agreeing. It is carried by a
  simulator that runs in CI with planted bugs ([design.md](../design.md), verification), not by
  hope.
- Adding a kind later means one definition on the server and one mapping per app. No new endpoint.
- The server cannot query inside records with typed columns. Nothing in this project needs to.
- One lock per account means two devices of the same student wait for each other for a few
  milliseconds. Different students never do.
- An app version installed for years keeps speaking the format it shipped with. Formats only grow:
  see [D11](D11-restore-pause-versions.md).

## Approval

- D01: approved by advisor (Claude Opus 5.6 xhigh, task cloud-sync-gate-design-r1, round 1),
  2026-12-23, verdict `approve_with_edits`, all edits applied; mandate: "auto until the roadmap is approved";
  evidence `D01-own-protocol.md` body sha256 `dc57fbc29f00`
