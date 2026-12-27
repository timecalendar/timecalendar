---
kind: ticket
id: T02
epic: E01
status: planned
traces-to: [P03, D02]
depends-on: []
size: L
confidence: medium
---

# T02: The server wakes the phones that can use it, and answers them cheaply

## Outcome

A phone that says it can refresh in the background gets a message that starts it, and its request costs the server one read of what is stored.

## Scope

- `refreshesInBackground`, optional, on the subscription: saved, false when absent. One column with a default, added without a rewrite of the table.
- `content-available` and the push type `alert` on the alerts about the timetable, for these subscriptions only, behind a setting of the server that is off by default and changes without a release. The setting is in the chart of `k8s/timecalendar`.
- Once a day, early in the morning and spread over an hour, a message to these same subscriptions with `content-available`, no alert, the push type `background` and priority 5. It carries the calendars of the subscription, because the sending job drops a message without them, and an `action` of its own, so that an open app does not take it for a change. Same setting. A subscription with notifications turned off gets none.
- `background`, optional, on the refresh request: the stored answer, no visit to a school, no mark of last access, and the student is not counted as active.
- The generated clients, and one attribute on the existing measures of messages and refreshes to tell the background ones apart.

## Definition of done

- The message to a subscription without the field is byte for byte the one of today, checked in a test. The same for the refresh request.
- With the setting off, no message has `content-available`, and the daily one is not sent.
- The daily message is sent once to each phone, also when the server restarts in the middle or two servers run.

## Acceptance and verification

- Tests on the real database: a calendar that is due is not read from the school with `background: true`, and is read without it. The date of last access moves only without it.
- Tests of the message for one change, for a digest, for each kind of subscription and with the setting off. Messages that are not about the timetable never have the field.
- The recorded requests of the old Flutter app and of installed versions still pass (`server/src/installed-versions`).

## Product QA

QA: deferred-to-epic E01. No installed app sends the two fields. J1 exercises it.

## Likely work sites and reading

- `server/src/modules/firebase`, `notifier`, `notification-subscription`, `calendar-sync`; `openapi/`
- [design.md](../../design.md#load-on-the-server)

## Size and confidence drivers

Known ground. The care is in the old apps, which must see no difference, and in the daily message, which must not start every phone in the same minute.
