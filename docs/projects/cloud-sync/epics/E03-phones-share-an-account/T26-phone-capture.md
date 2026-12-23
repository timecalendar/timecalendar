---
kind: ticket
id: T26
epic: E03
status: planned
traces-to: [P02, P06, D02, D03, D04, D11]
depends-on: [T19, T42, T43, T09, T10]
size: L
confidence: medium
---

# T26: [timecalendar] The phone remembers what has not been sent

## Outcome

Every edit and its place in the queue are saved together. Without an account nothing is recorded, and no save is slower.

## Scope

- Queue and state tables of [D03](../../decisions/D03-device-memory.md), with one row per changed field, and one row for a new item. The one write function of T43 now writes the queue in the same transaction.
- In tests only, database triggers record every write to a synced table. A write without its row in the queue fails the test.
- Reset, import from the old app, demo data and names sent by the server are not taken for edits of the student.
- The queue belongs to one account and one server address, so that a preview build that changes server never sends it elsewhere.
- A check in CI refuses a build of the channel with accounts that lacks the queue.

**Depends on:** it is the storage adapter of T19 and T42, behind the write function of T43, over the tables left by T09 and T10.

## Definition of done

- A new place that writes synced data without the queue fails a test.
- The simulator passes with the real phone adapter on SQLite.

## Acceptance and verification

- Kill between the two writes, in a test.
- Return to the previous update of the same channel, edits, then update: the edits are sent.
- Tables emptied by accident: the device downloads everything, and nothing is deleted elsewhere.
- Time of a save with 6,000 records, with and without an account.

## Product QA

QA: required, because every save of the app goes through it. The existing journeys, and an update from the previous preview build with a full database.

## Likely work sites and reading

- `mobile/src/db/schema.ts`, `migrate.ts`, `reset.ts:34`, `legacy-migration.ts:195`
- [X05](../../research/X05-mobile-capture-spike.md), the list of all write paths and a prototype

## Size and confidence drivers

The prototype covers two kinds out of six and used triggers. The queue itself ran only in Node. T43 has already brought the write paths together.
