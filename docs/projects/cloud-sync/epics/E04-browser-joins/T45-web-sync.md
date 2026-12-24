---
kind: ticket
id: T45
epic: E04
status: in-progress
traces-to: [P01, P02, P05, P06, D02, D03, D08]
depends-on: [T50, T11]
size: L
confidence: medium
---

# T45: [timecalendar] The browser remembers what has not been sent, or keeps nothing

## Outcome

The website has the storage of the sync engine in two forms: a database of its own for the account, or memory only. Two tabs never send the same edit twice, and sign-out leaves nothing behind.

## Scope

- The storage with the interface of T50, on Dexie and in memory, with the same queue for both: the result of a comparison is applied in one transaction, and a text thrown away by a deletion is saved with that deletion, to be offered back by T44. The write function of T11 adds the rows of the queue.
- One tab sends at a time, the others repaint.
- What the browser held before stays aside: its own copy for 30 days when the box was ticked, hidden and untouched when it was not. It can be put back before sign-out erases the rest.
- Sign-out clears the rows, then removes the account's database, with what this browser had given to the account, the block of the old version included. The other tabs are told: they empty their memory, let go of the database and show the signed-out page.
- Each call names the account of the data on screen. On `OTHER_ACCOUNT` the tab empties itself.
- Forms keep what is typed when data arrives.
- The third form of `owner`, `{ "classId" }` ([design.md](../../design.md)), is stored and sent back as it came.
- Before the first row is sent or received, subjects saved under a title cut at 300 characters are copied, in one
  transaction, to every whole title that starts the same, from refreshed timetables only. Rows without a match are kept.
  The function that makes the key changes in the same release, with a new version of the database.

**Depends on:** the interface and the tests of T50, and the store of T11.

**To settle first:** what happens when two browsers link the same old mark to two different classes.

## Definition of done

- The same tests pass on both forms and on the storage in memory of T50.
- Unticked, the storage of the browser is the same before sign-in and after sign-out.
- A tab that holds the database open cannot keep the rows.

## Acceptance and verification

- The prototype's table of tests, on the real store, in three browsers: a sending tab closed, two tabs editing one item, a tab asleep during a sign-out.

## Product QA

QA: deferred-to-epic E04. Nothing changes without an account.

## Likely work sites and reading

- `web/src/modules/sync/` (new), `web/src/modules/calendar/store/`
- [X03](../../research/X03-web-store-and-parity.md) parts 2 and 5, [D08](../../decisions/D08-web-session-and-storage.md)

## Size and confidence drivers

The engine is shared. Tabs, locks and memory mode are specific to the web, and a prototype exists.
