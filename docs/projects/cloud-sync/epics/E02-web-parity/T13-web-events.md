---
kind: ticket
id: T13
epic: E02
status: planned
traces-to: [P07, D09]
depends-on: [T11]
size: L
confidence: medium
---

# T13: [timecalendar] Personal events on the website

## Outcome

A student adds, changes and removes a personal event on the website, with undo, even without any school calendar.

## Scope

- Form with title, start, end, place, description and colour. The rules and defaults of the phone are written in `client-core/`, and the phone keeps its own copy until version 4 is out.
- "New event" button, details view, removal with undo.
- Personal events appear in the grid, the agenda, the search and the printed page.
- A workspace with only personal events opens on the calendar, not on the welcome screen.
- The form keeps what is typed when data changes behind it, and saves only the fields that were changed.

**Depends on:** events are rows of the store of T11.

## Definition of done

- The phone and the website accept and refuse the same events.

## Acceptance and verification

- One table of examples for the form rules, on the website and against the phone's files.
- Playwright: create without a calendar, edit, remove, undo, reload. Change of hour in March and October.

## Remaining step: the phone

Waits for the owner to say that version 4 is out. The ticket is complete only after it.

- `mobile/src/features/personal-events/form/` uses the package and its copy of the rules is deleted.
- The phone runs the table of form examples in its own tests.

## Product QA

QA: required. The whole journey with a keyboard and at 390 pixels.

## Likely work sites and reading

- `mobile/src/features/personal-events/form/`
- `web/src/modules/calendar/components/CalendarWorkspace/`, `SubjectEditorSheet/` as a model
- [X03](../../research/X03-web-store-and-parity.md) section 4.4, the `hasCalendars` condition

## Size and confidence drivers

The largest form of the website, without a date library: native date and time fields.
