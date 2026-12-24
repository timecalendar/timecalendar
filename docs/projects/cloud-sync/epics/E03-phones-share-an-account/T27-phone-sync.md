---
kind: ticket
id: T27
epic: E03
status: planned
traces-to: [P01, P02, P06, D01, D03]
depends-on: [T50, T58]
size: L
confidence: medium
---

# T27: [timecalendar] The phone syncs at the right moments, and the screens follow

## Outcome

The phone decides by itself when to sync, never twice at once, and what arrives shows on the screens, in the widgets, in the reminders and in the alerts.

## Scope

- The runner: start, every return to the front, two seconds after an edit, network back, pull to refresh, leaving the app. Within two seconds of an answer, a check waits for the end of these two seconds. One request at a time, waiting times after a failure.
- The network side of the engine: the generated client, the version header, an answer that is not ours (a hotel Wi-Fi page), 413.
- Screens refresh only what changed.
- After changes arrive: widgets, reminders and alert registrations follow.
- The part of the account screen that shows the last sync, what waits, and the support code.

**Depends on:** the interfaces, the stand-in and the storage in memory of T50, on the phone since T58. T55 connects the real session, storage and server.

## Definition of done

- Signed out, the runner does nothing and costs nothing at start.
- While 865 records arrive, the app opens in the same time and the list keeps moving. A touch can wait about 2 s on the
  CI emulator (0.3 s when nothing arrives). T55 owns this wait.

## Acceptance and verification

- With a false clock: each moment above, two at once, a failure that repeats, the app killed during a download.
- The two traps of the storage of the phone listed in X05.

## Product QA

QA: deferred-to-epic E03. Nothing runs without an account. T55 runs it on two phones.

## Likely work sites and reading

- `mobile/src/features/sync/`, `mobile/src/features/calendar/data/sync/startup.ts`, `mobile/src/api/query-managers.ts`
- `mobile/src/features/notifications/data/notification-sync-runtime.ts` as a model, `widgets/`, `class-reminders/`
- [X05](../../research/X05-mobile-capture-spike.md) sections 4 and 5

## Size and confidence drivers

Known moments and an existing model for the notifications.
