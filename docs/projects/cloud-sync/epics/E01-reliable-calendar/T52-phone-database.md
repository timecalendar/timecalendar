---
kind: ticket
id: T52
epic: E01
status: planned
traces-to: [P02, P08, D02, D03, D04, D06]
depends-on: []
size: M
confidence: medium
---

# T52: [timecalendar] The phone database is ready for everything that follows

## Outcome

One change of the phone database adds every table and column this project needs, one function writes the student's edits,
and both are tested on a real database.

## Scope

- One migration that only adds: the copy of the class on each task, a table for the marks on a class, the marks for a whole
  subject on the subject, positions of tasks that allow an insertion, a random `subscription_id` and a colour for each calendar,
  the queue and state tables of [D03](../../decisions/D03-device-memory.md), a place for the fields and kinds of a newer
  version, the tables that hold a full download beside the data and the copy of the phone's data set aside for 30 days of
  [D04](../../decisions/D04-joining-and-leaving.md), the state "no longer exists" of a calendar (T49), and the texts offered back.
- The write function for the student's edits, with its final signature: create, change and delete, and several items in one
  transaction. A change names its kind, its id and the fields that changed. It saves the data and nothing else for now. T26 adds
  the queue inside it.
- The second function of [D03](../../decisions/D03-device-memory.md), for what is not an edit of the student: import from the old
  app, reset, demo data and names sent by the server.
- One file lists the write paths that use neither function yet, one line each. T09, T10 and T43 remove theirs, T55 checks that
  it is empty.
- The adapter of the research that gives Node's SQLite the shape the app's database driver expects, in
  `mobile/src/test-support/`. The repositories of personal events, tasks and calendars, and the reset, leave the false database.

## Definition of done

- T09, T10, T26, T28, T29, T30, T43 and T49 need no other change of the schema. The pull request goes through them one by one.
- No test of these four files uses the false database.
- An existing database opens after the migration with the same content.

## Acceptance and verification

- The migration on a database with 6,000 records, run twice, and after a return to the previous version.
- A deliberate failure in the second write of a transaction shows the first undone.

## Product QA

QA: none. No screen changes. The data moves are tested in T09, T10 and T43.

## Likely work sites and reading

- `mobile/src/db/schema.ts`, `migrate.ts`, `mobile/src/test-support/drizzle-sqlite.ts:13`, `fake-db.ts`
- [R11](../../research/R11-testing-rollout.md) section 3.3, [X05](../../research/X05-mobile-capture-spike.md) sections 1 and 3

## Size and confidence drivers

The adapter was run in Node with the 8 migrations, not inside Jest. Version 4 is not public, so a forgotten column costs
one more small migration, not a year of old installations.
