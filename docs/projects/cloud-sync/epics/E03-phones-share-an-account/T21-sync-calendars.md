---
kind: ticket
id: T21
epic: E03
status: planned
traces-to: [P01, P02, P08, D05]
depends-on: [T50, T51]
size: M
confidence: medium
---

# T21: [timecalendar] An account holds calendars that others may share

## Outcome

Calendars follow the student with their own name and visibility. The same school link added on two phones gives one calendar, and removing it changes nothing for other people.

## Scope

- The definition of the kind `calendar`, in its own file: link by the token that the creating change carries, recognition of the same calendar inside one account, and the answer that tells a device which id to use.
- The id of a merged calendar stays known as long as the account lives. The calendar that stays receives the name or colour it never had.
- A calendar deleted from the server since: the change is refused with its reason, and the rest continues.
- `POST /v1/account/calendar-matches`, which stores nothing.
- The job for calendars unused for 365 days skips those linked to an account. Deleting an account removes its links only.

**Depends on:** the format of T50 and the tables of T51. It is tested through its own functions, and through the route once T20 is merged.

## Definition of done

- No answer tells an account anything about another account or returns a school address.

## Acceptance and verification

- Two devices that add the same link at the same moment.
- Token wrong, token of another calendar, 31st calendar, calendar deleted since, repair after a restore, old request about a merged id after a removal.
- The 365-day job with linked calendars.

## Product QA

QA: deferred-to-epic E03. Switched off, and no client calls it yet.

## Likely work sites and reading

- `server/src/modules/sync/`, `server/src/modules/calendar/models/calendar.entity.ts`, `server/src/modules/data-retention/`
- [X01](../../research/X01-protocol-spike.md), calendar cases, [R10](../../research/R10-gap-hunt.md) section 6

## Size and confidence drivers

Clear rules. The race between two devices is the delicate part.
