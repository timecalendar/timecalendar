---
kind: ticket
id: T49
epic: E01
status: planned
traces-to: [P08, P09, D05]
depends-on: []
size: L
confidence: high
---

# T49: [timecalendar] A calendar never disappears without a word

## Outcome

Removing a calendar on one device leaves it on the others: a new phone restored from the old one, or all the devices of
one account. When the server really no longer has one of five calendars, the student reads it on that calendar, its
last classes stay visible, and the four others refresh.

## Scope

*Removing*

- `POST /v1/calendars/delete` checks the token, answers as today, and leaves the calendar in place.
- A server command deletes one calendar on a written request to support. It asks for the token or the id of the
  calendar, and shows when it was last opened. The contact form sends the id. The server gives an id only to who sent
  the token, so both show that the person holds the calendar.
- The texts say it plainly: removing takes the calendar off this device, our copy goes after a year without use, or on
  request. This concerns the privacy policy in French and English, and `mobile/store/data-safety.md`, which today both
  promise an immediate deletion.
- The daily job that deletes calendars nobody opened for 365 days stays as it is.

*Missing*

- `POST /v1/calendars/sync` answers `{ calendars, statuses }`: the calendars, and one status per token. `found` means that
  the server has this calendar. Its classes are the last ones the server saved, even when the school does not answer or
  the refresh of this calendar fails for another reason. A calendar whose classes were never saved is `found` and is left out
  of `calendars`: the device keeps what it has. `not_found` means only that the server has no calendar for this token. A fault that stops the whole answer is an error of the request, never a status.
- `POST /calendars/sync` keeps its bare array, the only answer that installed apps can read.
- The phone replaces events only for calendars that came back. With a single missing calendar the refresh succeeds.
- The phone and the website show "Ce calendrier n'est plus disponible" on the calendar, with actions to add it again and to remove it.
- French and English, readable by a screen reader.

## Definition of done

- No route deletes a calendar, and a device that still holds one opens it after another device removed it.
- No answer of the server can empty a calendar that is missing from it.

## Acceptance and verification

- Server tests on Postgres: request, opening afterwards, request repeated, unknown token, the 365-day job before and
  after a request, the list of statuses.
- A refresh from the phone, from the website and from the Flutter app each count as an opening.
- The answers of the removal route keep their codes, so that installed apps empty their queue of removals.
- Phone tests on real SQLite: 1 of 1 and 1 of 5 missing. Web store tests and a story for the state.
- `mobile/store/store.test.ts` passes.

## Product QA

QA: required. On a local environment, one calendar on an emulator and on the website: remove on one, refresh on the other.
Then delete one of two calendars in the database, and refresh on both.

## Likely work sites and reading

- `server/src/modules/calendar/controllers/calendar-v1.controller.ts`, `services/calendar.service.ts:118`,
  `repositories/calendar.repository.ts:284`, `server/src/modules/data-retention/` for its tests
- `mobile/src/features/calendar-sources/data/user-calendars/pending-deletes.ts`, `mobile/src/features/calendar/data/sync/sync.ts:91`,
  `sync/repository.ts:58`, `web/src/modules/calendar/store/`
- `web/src/locales/*/privacyPolicy.json`, key `identifiers`; `mobile/store/data-safety.md`, "Overview"
- [D05](../../decisions/D05-calendars.md), "Removing a calendar never deletes it for others", [R06](../../research/R06-edge-cases.md) case D3

## Size and confidence drivers

Small changes with clear tests, in the three applications. The command and the texts take part of the size.
