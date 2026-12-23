---
kind: ticket
id: T49
epic: E01
status: planned
traces-to: [P08, P09, D05]
depends-on: []
size: M
confidence: high
---

# T49: [timecalendar] Removing a calendar never takes it away from somebody else

## Outcome

Any app version can remove a calendar from its own device. Every other device that holds it keeps it: today a new phone
restored from the old one, tomorrow all the devices of one account. Our copy is deleted when nobody opened it for a year.

## Scope

- `POST /v1/calendars/delete` checks the token, answers as today, and leaves the calendar in place.
- A server command deletes one calendar on a written request to support. It asks for the token, and shows when the
  calendar was last opened.
- The texts say it plainly: removing takes the calendar off this device, our copy goes after a year without use, or on
  request. This concerns the privacy policy in French and English, and `mobile/store/data-safety.md`, which today both
  promise an immediate deletion.
- The daily job that deletes calendars nobody opened for 365 days stays as it is.
- The description of the route in the OpenAPI document changes too, and the generated clients with it.

## Definition of done

- No route deletes a calendar.
- A device that still holds the calendar opens it after another one removed it.

## Acceptance and verification

- Server tests on Postgres: request, opening afterwards, request repeated, unknown token, the 365-day job before and
  after a request.
- A refresh from the phone, from the website and from the Flutter app each count as an opening.
- The answers of the route keep their codes, so that the installed v4 apps empty their queue of removals.
- `mobile/store/store.test.ts` passes.

## Product QA

QA: required. On a local environment, one calendar on an emulator and on the website: remove on one, refresh on the other.

## Likely work sites and reading

- `server/src/modules/calendar/controllers/calendar-v1.controller.ts`, `services/calendar.service.ts:118`,
  `repositories/calendar.repository.ts`
- `server/src/modules/data-retention/`, for its tests
- `mobile/src/features/calendar-sources/data/user-calendars/pending-deletes.ts`
- `web/src/locales/*/privacyPolicy.json`, key `identifiers`; `mobile/store/data-safety.md`, "Overview"
- [D05](../../decisions/D05-calendars.md), "Removing a calendar never deletes it for others"

## Size and confidence drivers

Less code than today on the route. The command and the texts make the size.
