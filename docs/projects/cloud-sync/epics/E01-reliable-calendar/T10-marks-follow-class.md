---
kind: ticket
id: T10
epic: E01
status: planned
traces-to: [P08, D06, D11]
depends-on: [T52, T58]
size: L
confidence: medium
---

# T10: [timecalendar] Hidden classes and exam marks follow their class

## Outcome

A class hidden or marked as an exam stays so when the school moves it. When it cannot be found, nothing else is hidden or marked by mistake.

## Scope

- Hidden classes and exam marks move from two blocks of text to the rows of T52: one record per class with its fingerprint as key, and marks for a whole subject on the subject.
- A mark whose class is unknown at the import keeps a key made from the id alone, and receives its copy when the class is seen again.
- A new mark on a class that already has a record goes into that record. Showing or unmarking a class changes every record that matches it.
- The import remembers the text it read and applies only differences at the next start. The old text is never written or deleted.
- Every mark goes through the write function. Undo restores what one action changed, not the whole set.
- The screen of hidden classes lists those not found with their old name, and says that alerts can still arrive for a hidden class.
- Writing 1,000 marks stays under 100 ms on the reference phone.

**Depends on:** the table and the write function of T52, and the function of T08 on the phone (T58).

## Definition of done

- The app no longer reads marks from the blocks of text, except for the import.
- An exam mark removed by the student never returns from an older record.

## Acceptance and verification

- Tests of the import: empty, large, damaged text, second start, return to the previous build with new marks, then update.
- The table of cases of T08 for marks.
- Measure of the write time before and after.

## Product QA

QA: required, because it moves data students already have. Same journeys as T09, with marks.

## Likely work sites and reading

- `mobile/src/features/hidden-events/data/store.ts:23`, `ui/hidden-events-screen.tsx:118`
- `mobile/src/features/calendar/data/exam-overrides-store.ts:23`, `hidden-filter.ts`
- `mobile/src/storage/migration-participants.ts`
- [X05](../../research/X05-mobile-capture-spike.md) section 3, a working prototype for hidden classes

## Size and confidence drivers

A prototype exists for hidden classes, not for exam marks.
