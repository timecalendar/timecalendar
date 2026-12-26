---
kind: ticket
id: T03
epic: E01
status: planned
traces-to: [P02, P04, D02, D03]
depends-on: [T01, T02]
size: L
confidence: medium
---

# T03: Changing a series without losing a date

## Outcome

One function turns "what the student changed" and "this event, the following ones or all" into the records to write, the same on the phone and the website.

## Scope

- `planSeriesEdit` in `client-core/src/events/`: change and delete, the three answers, a new rule, a new end, "Jamais", a day that moves, tasks and an exam mark on one date.
- Which answers are offered, as a function that the screens call.
- The order of the records, and the opposite list for the undo.
- Each edit is also cut after each record, and with each creation refused: the calendar of the other devices is one that [design.md](../../design.md#security-and-integrity) describes.
- The simulator plays these edits, with its new rules.

**Three pull requests:** the function with its examples, then the simulator, then what the student did not touch, read again when it is saved. The last one comes after T05 and the form of the website,
and corrects the form in one place, before the plan, the preview and the date that the screen shows next read it.

## Definition of done

- Each row and each paragraph of [D03](../../decisions/D03-this-following-all.md) has an example in `repeats.json`, with real dates and the expected records.
- The simulator finds no wrong date outside the cases listed in [the open risks](../../design.md#open-risks), with requests of one change, lost answers and a restore.

## Acceptance and verification

- Thursdays from 8 to 29 October, the 15th removed, the 22nd moved to Friday the 23rd with a note. "All, 19:00": the 15th stays hidden, the 22nd keeps its hour and its
  note, the others are at 19:00.
- The same series, a new room for the following ones, from the moved date: one new series, Thursdays with the new room, and the open date with the new room and its note, still on the 23rd. Then a second cut on the 29th and
  the middle part deleted: its dates do not come back from the first part, and the 29th stays.
- A changed date deleted with the following ones, the end moved later, and that date changed again: it stays on the other devices.
- All moved from Thursday to Friday, then back: the hidden and the changed dates are the ones from the start, and no mark was written. The same for a daily series with two hidden days in a row.
- Monday and Tuesday, one date moved by one day; a monthly date moved to another month; a date with its own hour whose hour changes: "Cet événement" only.
- Thursdays until Friday 18 December moved by 6 days and back: the same dates, and no 24 December.
- A date kept by "Jamais" that starts to repeat again: the old series still shows its earlier dates, and the new one does not end at the next part.
- The day and the rule changed in one save, for the following ones and for all.
- The laptop moves the series while the phone, without a network, hides one date: that date is hidden on its new day.
- A date that holds only a task takes the new place of all. One whose place was typed on another device keeps it, in both orders of arrival.
- Cut on 22 October, then "Jamais" on 22 October: the 22nd shows once, with its task, and the 29th does not return at the old hour. The same on the first date of a series whose first day was removed.
- "Jamais" on a changed date with tasks: that date stays with them, and so do the later dates that were changed.
- A series whose open date is the only one that shows: a new place, a new end, "Jamais" and a deletion, each without a question about dates.
- The series goes from 18:30 to 19:30 elsewhere while the form is open, then only a title is saved: that date is at 19:30 too, for each answer and "Jamais". The same with another day and days of the
  week typed together: no day shows the event twice.
- An edit undone shows the calendar from before, with its tasks, and follows later changes of the series. What stays behind: a mark set to false, an event of its own equal to the series, new ids after a deletion.

## Product QA

QA: deferred-to-epic E01. No app calls it yet. J2, J3 and J5 exercise it.

## Likely work sites and reading

- `client-core/src/events/`, `client-core/test/sync/simulator/`
- [D02](../../decisions/D02-a-changed-date-is-an-event.md), [D03](../../decisions/D03-this-following-all.md)

## Size and confidence drivers

The largest piece of reasoning of the project, and the one that can send a student to the wrong day. Reviewed alone before its merge, by another model than its author.
