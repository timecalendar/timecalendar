---
kind: ticket
id: T14
epic: E02
status: planned
traces-to: [P07, D06, D09]
depends-on: [T12, T13]
size: L
confidence: medium
---

# T14: [timecalendar] Tasks on classes and events

## Outcome

A student writes tasks on a class or on a personal event, ticks them, orders them, and sees "2/5" on the tile.

## Scope

- List in the details view: add, edit, tick, remove with undo, move up and move down.
- Count on the tile and in the agenda, spoken by a screen reader.
- Removing an event removes its tasks, and undo brings both back.
- Positions allow an insertion between two tasks without renumbering the others.

**Depends on:** tasks attach to the class copy of T12 and to the events of T13.

## Definition of done

- A task keeps its text while it is being typed, whatever else changes.

## Acceptance and verification

- Rules of order and of ownership tested in the package, used by the website.
- Playwright: add three, reorder, tick, remove the event, undo, reload.

## Remaining step: the phone

Waits for the owner to say that version 4 is out. The ticket is complete only after it.

- `mobile/src/features/event-checklists/` uses the rules of order and of ownership of the package.

## Product QA

QA: required. On a local environment, tasks on a class of the test feed, which then moves, then disappears.

## Likely work sites and reading

- `mobile/src/features/event-checklists/`
- `web/src/modules/calendar/components/EventDetailSheet/`, `CalendarEventTileUI.tsx`

## Size and confidence drivers

The design system has no row for a task. Order by buttons, no drag.
