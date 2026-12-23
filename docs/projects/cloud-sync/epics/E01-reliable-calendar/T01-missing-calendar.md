---
kind: ticket
id: T01
epic: E01
status: planned
traces-to: [P08, D05]
depends-on: []
size: M
confidence: high
---

# T01: [timecalendar] A calendar that no longer exists says so

## Outcome

When the server no longer has one of five calendars, the student reads it on that calendar. Its last classes stay visible and the four others refresh.

## Scope

- The answer of the calendar sync route gains a list with one status per token: found, or not found. Old clients ignore it.
- The phone replaces events only for calendars that came back. With a single missing calendar the refresh succeeds.
- The phone and the website show "Ce calendrier n'est plus disponible" on the calendar, with actions to add it again and to remove it.
- French and English, readable by a screen reader.

## Definition of done

- No answer of the server can empty a calendar that is missing from it.

## Acceptance and verification

- Server test for the list.
- Phone tests on real SQLite: 1 of 1 and 1 of 5 missing.
- Web store tests and a story for the state.

## Product QA

QA: required. On a local environment (`pnpm worker up`), delete one of two calendars in its database, then refresh on phone and web.

## Likely work sites and reading

- `server/src/modules/calendar/repositories/calendar.repository.ts:284`
- `mobile/src/features/calendar/data/sync/sync.ts:91`, `sync/repository.ts:58`
- `web/src/modules/calendar/store/workspaceReducers.ts:182`
- [R06](../../research/R06-edge-cases.md) case D3

## Size and confidence drivers

Three small changes with clear tests. The generated clients change in both apps.
