---
kind: ticket
id: T43
epic: E03
status: planned
traces-to: [P02, P08, D02, D03, D05]
depends-on: [T52, T58]
size: L
confidence: medium
---

# T43: [timecalendar] A form saves only what the student changed

## Outcome

Edits of personal events, subjects and calendars go through the write function, and a save touches only the fields the student changed. A text being typed stays when the data changes behind it.

## Scope

- Every screen that writes a personal event, a subject or a calendar calls the write function of T52 and names the fields that changed. Tasks belong to T09, marks on a class to T10.
- The forms of personal events and of subjects save only the changed fields and keep what is typed.
- Undo restores only what its action changed. "Reset all subjects" resets only the subjects known on this phone.
- Existing calendars receive their `subscription_id`. The present key stays the id of the server's calendar. The import from the old Flutter app fills it too.
- In tests only, database triggers record every write to a table of the six kinds. A write outside the two functions of T52 fails the test, unless its path is still in the list of T52. This ticket removes the paths of its three kinds, T09 and T10 remove theirs.

**Depends on:** the write function and the columns of T52, and the shared text rules on the phone (T58).

## Definition of done

- No screen or import writes one of its three kinds directly.
- A student sees no difference, except that typed text is no longer replaced.

## Acceptance and verification

- Cases 37 to 40 of [edge-cases.md](../../edge-cases.md), each as a test on real SQLite.
- Update from the previous build with a full database, return, and update again.
- Time of a save with 6,000 records, before and after.

## Product QA

QA: required, because every save of the app goes through it. The existing journeys, with an edit from another screen while a form is open.

## Likely work sites and reading

- [X05](../../research/X05-mobile-capture-spike.md) section 1, the list of all write paths
- `mobile/src/features/personal-events/form/build.ts:16`, `data/repository.ts:53`
- `mobile/src/features/subject-customization/ui/subject-editor-screen.tsx:51`
- `mobile/src/features/calendar-sources/data/user-calendars/`, `legacy-migration/`

## Size and confidence drivers

The write paths are listed.
