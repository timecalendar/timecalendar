---
kind: ticket
id: T03
epic: E02
status: planned
traces-to: [P02]
depends-on: []
size: M
confidence: high
---

# T03: [timecalendar] Removing a calendar never takes it away from somebody else

## Outcome

Any app version can remove a calendar from its own device. The phones of other people that hold it keep it. A calendar
that nobody opens for a year is deleted.

## Scope

- `POST /v1/calendars/delete` checks the token, answers as today, and leaves the calendar in place.
- A server command deletes one calendar on a written request to support. It asks for the token, and shows when the
  calendar was last opened.
- The texts say it plainly: removing takes the calendar off this device, our copy goes after a year without use, or on
  request. This concerns the privacy policy in French and English, and `mobile/store/data-safety.md`, which today both
  promise an immediate deletion.
- The daily job that deletes calendars nobody opened for 365 days came with #706 and never ran in production. It counts
  and logs before it deletes. When more calendars are due than `RETENTION_INACTIVE_CALENDARS_MAX` (default 1,000), it
  deletes no calendar and reports a failure. The other cleanings of the job still run.
- The description of the route in the OpenAPI document changes too, and the generated clients with it.

## Definition of done

- No route deletes a calendar.
- A phone that still holds the calendar opens it after somebody else removed it.

## Acceptance and verification

- Server tests on Postgres: request, opening afterwards, request repeated, unknown token, the 365-day job before and
  after a request, the stop above the set number.
- A refresh from the phone, from the website and from the Flutter app each count as an opening.
- The answers of the route keep their codes, so that preview builds already installed empty their queue of removals.
- `mobile/store/store.test.ts` passes.

## Product QA

QA: required. On a local environment, one calendar on an emulator and on the website: remove on one, refresh on the other.

## Likely work sites and reading

- `server/src/modules/calendar/controllers/calendar-v1.controller.ts`, `services/calendar.service.ts:118`,
  `repositories/calendar.repository.ts`
- `server/src/modules/data-retention/`, `server/src/config/constants.ts:61`
- `mobile/src/features/calendar-sources/data/user-calendars/pending-deletes.ts`
- `web/src/locales/*/privacyPolicy.json`, key `identifiers`; `mobile/store/data-safety.md`, "Overview"
- The decision on calendars, "Removing a calendar never deletes it for others", in [cloud sync](../../../cloud-sync/decisions/)

## Size and confidence drivers

Less code than today on the route. The command, the stop of the job and the texts make the size.
