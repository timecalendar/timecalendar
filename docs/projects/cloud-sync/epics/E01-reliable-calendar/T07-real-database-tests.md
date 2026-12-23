---
kind: ticket
id: T07
epic: E01
status: planned
traces-to: [P02, P08]
depends-on: []
size: S
confidence: high
---

# T07: [timecalendar] Phone saves are tested on a real database

## Outcome

A test of a phone repository that writes twice in one transaction runs on real SQLite, and fails if the second write is not undone with the first.

## Scope

- The adapter from the research that gives Node's SQLite the shape the app's database driver expects, in `mobile/src/test-support/`.
- The repositories of personal events, tasks and calendars, and the reset, leave the false database.
- The committed migrations are applied in the tests.

## Definition of done

- No test of these four files uses the false database.

## Acceptance and verification

- `jest --runInBand` on the touched files, then CI.
- A deliberate failure in the second write shows the first undone.

## Product QA

QA: none. Tests only.

## Likely work sites and reading

- `mobile/src/test-support/drizzle-sqlite.ts:13`, `fake-db.ts`
- [R11](../../research/R11-testing-rollout.md) section 3.3, with the code

## Size and confidence drivers

The adapter was run in Node with the 8 migrations. It was not run inside Jest.
