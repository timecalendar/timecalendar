---
kind: ticket
id: T14
epic: E02
status: planned
traces-to: [P07, D06, D09]
depends-on: [T11, T12, T08]
size: L
confidence: medium
---

# T14: [timecalendar] Tasks on classes and events, and one list of them all

## Outcome

A student writes tasks on a class or on a personal event, ticks them, orders them, and sees "2/5" on the tile. One page lists every task by date and ends with the tasks whose class disappeared, which can be attached to another class.

## Scope

*On a class or an event*

- List in the details view: add, edit, tick, remove with undo, move up and move down.
- Count on the tile and in the agenda, spoken by a screen reader.
- Removing an event removes its tasks, and undo brings both back.
- Positions allow an insertion between two tasks without renumbering the others. The rules of order and of ownership are written in `client-core/`.

*The page*

- Tasks by date, then "Tâches sans cours" with the old name and date.
- Tick, open the class, attach to another class, undo. No filter and no quick add.
- A task whose `owner` is `{ "classId" }` ([design.md](../../design.md)) is listed without a name, and attaching it replaces the whole `owner`.

**Depends on:** tasks are rows of the store of T11, attached to the class copy of T08. It starts after T12, which changes the same details view, and is written beside T13: the second of T13 and T14 to merge connects tasks to personal events.

## Definition of done

- A task keeps its text while it is being typed, whatever else changes.
- Every task in the browser is reachable from the page.

## Acceptance and verification

- Rules of order and of ownership tested in the package, used by the website.
- Playwright: add three, reorder, tick, remove the event, undo, reload. A class that disappears.
- Store test: the page and the database hold the same number of tasks in every case of the table.

## Product QA

QA: required. On a local environment, tasks on a class of the test feed, which then moves, then disappears.

## Likely work sites and reading

- `mobile/src/features/event-checklists/`, `mobile/src/features/tasks-hub/data/selectors.ts` for the order
- `web/src/modules/calendar/components/EventDetailSheet/`, `CalendarEventTileUI.tsx`, `SubjectsManagerSheet/` as a model

## Size and confidence drivers

The design system has no row for a task. Order by buttons, no drag. If the project grows, keep only the part "Tâches sans cours" of the page.
