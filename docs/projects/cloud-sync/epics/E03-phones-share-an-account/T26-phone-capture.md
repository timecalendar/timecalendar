---
kind: ticket
id: T26
epic: E03
status: planned
traces-to: [P02, P06, D02, D03, D04, D11]
depends-on: [T50, T52, T58]
size: L
confidence: medium
---

# T26: [timecalendar] The phone remembers what has not been sent

## Outcome

Every edit and its place in the queue are saved together. Without an account nothing is recorded, and no save is slower.

## Scope

- The write function of T52 adds the rows of the queue in the same transaction, one row per changed field, and one row for a new item.
- The storage of the sync engine on the phone, with the interface of T50: read the queue and the values, apply a page in one transaction, hold a full download beside the data, apply the result of a comparison in one transaction.
- When a page deletes an item and throws a text away, the text to offer back is saved in the same transaction. T30 shows it.
- Reset, import from the old app, demo data and names sent by the server are not taken for edits of the student.
- The queue belongs to one account and one server address, so that a preview build that changes server never sends it elsewhere.
- A check in CI refuses a production build or a production update while the list of T52 (write paths that use neither function) is not empty, and any build or update that lacks the queue. The rule is written in `mobile/RELEASES.md`, under "Rules".

**Depends on:** the interface of T50, the tables and the write function of T52, and the package on the phone (T58). It never waits for T09, T10 or T43: they call the function, this ticket changes its inside.

## Definition of done

- Signed out, the queue stays empty whatever is edited.
- The same tests pass on this storage and on the storage in memory of T50.

## Acceptance and verification

- Kill between the two writes, in a test.
- Return to the previous update of the same channel, edits, then update: the edits are sent.
- Tables emptied by accident: the device downloads everything, and nothing is deleted elsewhere.
- Time of a save with 6,000 records, with and without an account.
- Time of "show all" and its undo with 100 and 1,000 marks, with and without an account, on an emulator. Above 170 ms for 100 marks, the write function prepares its statements once ([X05](../../research/X05-mobile-capture-spike.md), section 4).

## Product QA

QA: deferred-to-epic E03. Nothing changes without an account. T55 runs the existing journeys on it.

## Likely work sites and reading

- `mobile/src/features/sync/`, `mobile/src/db/reset.ts:34`, `legacy-migration.ts:195`
- `.github/workflows/mobile-release.yaml`, `mobile-ota.yaml`, `mobile/RELEASES.md`
- [X05](../../research/X05-mobile-capture-spike.md), the list of all write paths and a prototype

## Size and confidence drivers

The prototype covers two kinds out of six and used triggers. The queue itself ran only in Node.
