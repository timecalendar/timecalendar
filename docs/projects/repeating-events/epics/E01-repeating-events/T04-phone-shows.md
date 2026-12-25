---
kind: ticket
id: T04
epic: E01
status: planned
traces-to: [P01, P04, D01, D02]
depends-on: [T01, T02, T12]
size: L
confidence: medium
---

# T04: The phone shows every date of a series

## Outcome

A series that arrives on the phone shows on each date, everywhere the app shows events. Nothing changes for the student who has none.

## Scope

- Database: the two columns, the table `date_marks` and the indexes, in a migration generated in this ticket. `dateMark` enters `KIND_TABLES` (`record-kinds.ts`), `REQUIRED` and `RECORD_TABLES`
  (`sync-operations.ts`), `NATURAL_KINDS` (`write-records.ts`) and `BACKEND_BOUND_TABLES` (`reset.ts`).
- The phone says format 2 from this ticket on ([D04](../../decisions/D04-merged-hidden.md)): `PHONE_SYNC_FORMAT` is removed.
- The three reads: dates of a range, next date, stored events. Each place of [the table of readers](../../design.md#data-and-contracts) uses the right one.
- A date is opened by its event and its day, from the calendar, the widget, a reminder and a link.
- Details: the line of the rule, "Modifié pour cette date" (`details`, [R4](../../screens.md#r4-the-details)).
- The repeat symbol on the tiles of the day, the week and the agenda, with its words for the screen reader (`calendar`, [R6](../../screens.md#r6-in-the-calendar-and-the-lists)).
- List of personal events and search: one line per series, with its rule ([R6](../../screens.md#r6-in-the-calendar-and-the-lists)).
- Words of a rule in French and English, screen reader labels.
- An unknown rule or zone: first date, and no editing.
- A series in the developer data for screenshots.

**Two pull requests:** the three reads and "an event and its day", with nothing visible. Then the migration, format 2 and the rest.

## Definition of done

- Each place of the table has a test with a weekly series, one hidden day and one changed date.
- "Modifier" and "Supprimer" from the menu of Home act on the date that was pressed.
- Home and the calendar open as fast as before with 60 series, measured with the tools of `mobile/perf/`.
- With no series on the phone, the start and the wait of a touch when 10 records arrive are not longer than on `main`, measured in the same run.
- Each table of `KIND_TABLES` is saved by `setAside`, returned by `putBack` and emptied by `erase`. One test goes through the list.
- From format 1 to format 2, on real SQLite with the real migration: an edit that waits is still sent, a series and a mark kept in `sync_unknown` are in their place before the first download, and
  a copy set aside in format 1 comes back with its rule and its marks.
- The undo keeps its rule once `repeat` and `partOf` have their columns: an event that the account sent back without them gets them back in place, and no second event appears.
- Reviewed together with T05, which is merged right after it ([D04](../../decisions/D04-merged-hidden.md)).

## Acceptance and verification

- A phone that had kept a series as unknown shows its dates at the first start after the update, without a network. It then downloads the account once, and a later edit of the rule stays.
- The cases of 29 March and 25 October run on a phone of each system, with the engine of the app.
- A series whose remaining dates all have a task: it is still in the search, the exams and the list of personal events.
- A mark that arrives alone from another device while the calendar is open: the date disappears.
- Two reminders of one series, two dates of it in the widget, and a task on one only: each date keeps its own. A date removed loses its planned reminder.
- A changed date moved from October to December does not leave the original in October.
- 25 October: the event keeps its hour when the phone shows the time of Paris, and shows the hour of the other place in another zone.

## Product QA

QA: required. Update of a phone that holds events and tasks, on iPhone and Android: same content, same reminders, same widget.

## Likely work sites and reading

- `mobile/src/db/{schema,sync-records,sync-operations,record-kinds,write-records,reset}.ts`, `mobile/src/features/calendar/data/{events,calendar-window-reader,event-details,event-decoder}.ts`
- `mobile/src/features/{class-reminders,widgets,search,tasks-hub,home,personal-events}/`, `mobile/src/features/calendar/data/routes.ts`

## Size and confidence drivers

Many readers and a migration. Each reader is small once the three reads exist.
