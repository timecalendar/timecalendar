---
kind: ticket
id: T07
epic: E01
status: planned
traces-to: [P01, P04, D01, D02, D05]
depends-on: [T01, T02, T11]
size: L
confidence: medium
---

# T07: The website shows every date of a series

## Outcome

A series in the browser or in the account shows on each date in the grid, the agenda, the search, the printed page and the next class.

## Scope

- Store: the two fields, and a table of marks in `localDatabase.ts` and in `accountDatabase.ts`. Both versions go up in this ticket, in one deploy. The upgrade of the account database moves the
  `dateMark` rows from `otherKinds` to their table. The website says format 2 from here on: `WEBSITE_SYNC_FORMAT` is removed.
- The one list of events of today becomes three reads: dates of a range, next date, stored events. Tasks do not depend on the range on screen.
- The dots of the small month, the weekend that hides when empty, and the jump to the next week that has an event.
- The selection knows an event and its day.
- Details: the line of the rule with the repeat icon of the design system (`details`, [R4](../../screens.md#r4-the-details)).
- The repeat symbol on the tiles of the day, the week and the agenda, with its words for the screen reader (`calendar`, [R6](../../screens.md#r6-in-the-calendar-and-the-lists)).
- Search and exams: one line per series.
- French, English, screen reader labels.

**Two pull requests:** the split of the one list, then the series.

## Definition of done

- Each place of [the table of readers](../../design.md#data-and-contracts) has a test with a weekly series, one hidden day and one changed date.
- A year of the calendar opens without a visible wait with 60 series.

## Acceptance and verification

- A browser that had kept marks in `otherKinds` opens the new version without a network: the hidden dates are hidden, no `dateMark` is left in `otherKinds`, and an edit that waits is still sent.
- `repeats.json` in a browser set to Paris and in one set to Montréal.
- A series without an end in the search, the exams and the printed page: no endless list.
- A mark that arrives alone from another device while the week is open: the date disappears.
- A series whose remaining dates all have a task: it is still in the search and the exams.
- A date hidden in another tab closes its details.
- Two tabs open during the update: neither loses an edit.

## Product QA

QA: required, before the merge, because the website goes to production with any deploy of the server. A workspace that holds events and tasks, opened with the new version: same content.

## Likely work sites and reading

- `web/src/modules/calendar/business/{personalEvents,useWorkspaceEvents,dateHelpers,tasks}.ts`, `store/`, `web/src/modules/sync/store/`
- `components/EventDetailSheet/EventInfoRowsUI.tsx`, `components/UpcomingExamsPanel/`, `components/CourseSearchDialog/`

## Size and confidence drivers

The split of the shared list touches every view of the calendar.
