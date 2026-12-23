---
kind: ticket
id: T03
epic: E01
status: in-progress
traces-to: [P08, D06]
depends-on: []
size: M
confidence: medium
---

# T03: [timecalendar] A renumbered timetable no longer sends false alerts

## Outcome

When a school recreates its classes with new ids, or when an id moves to another class, the student is alerted only for what really changed.

## Scope

- Match identical content first (title, start, end, place), then ids. Only what remains is a change.
- Compare future classes only, as today.
- Count changes per run, and runs where more than half of the classes changed.
- Keep the format of the change history.
- A test feed with versions of one invented school file: first, renumbered, moved, renamed, cancelled, back. A tester chooses the version. It exists only when `NODE_ENV` is `test` or `development`. T09, T10, T12 and T14 use it.

## Definition of done

- A file whose ids all change and whose classes do not gives no alert.
- A class that really moves still gives one.

## Acceptance and verification

- Replay of the public histories listed in [the notes of X02](../../research/X02-event-identity/README.md), fetched into a temporary folder and never committed, before and after, with numbers in the pull request.
- The existing tests of change detection pass, or the pull request explains each one that changed.

## Known limit

When one message combines several refreshes, `merge-calendar-changes.ts` keeps the last change of each id, so a change can
be missing from the message when a school gives an id to another class. The activity list is complete. This is older than
the ticket and is described in the [receipt](../../delivery-receipt.md#found-on-the-way-outside-these-tickets).

## Product QA

QA: required. On a local environment, import the test feed, serve the renumbered version, and check that no change appears in the activity screen.

## Likely work sites and reading

- `server/src/modules/calendar-log/models/change-detection/find-event-changes.ts`, `services/detect-calendar-change.service.ts`
- `server/src/e2e/`, `server/src/app.module.ts:30`
- [X02](../../research/X02-event-identity.md) sections 3.1 and 4.3

## Size and confidence drivers

The rule is short. The test feed is invented, so it holds no name of a person.
