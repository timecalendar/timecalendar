---
kind: ticket
id: T27
epic: E03
status: planned
traces-to: [P01, P02, P04, P06, D01, D03, D04]
depends-on: [T26, T25, T21]
size: L
confidence: medium
---

# T27: [timecalendar] A new phone finds everything

## Outcome

A phone signs in and confirms, its data goes up. An empty phone signs in, everything comes down. Later edits follow in both directions.

## Scope

- The runner: start, every return to the front, two seconds after an edit, network back, pull to refresh, leaving the app. Within two seconds of an answer, a check waits for the end of these two seconds. One request at a time, waiting times after a failure.
- An accepted change stops protecting its field. One that waits or was refused keeps the student's text on screen.
- Answers applied in one transaction. Screens refresh only what changed.
- Two simple cases of joining: the account does not exist yet, and the phone is empty. The sheet names the account, says it is empty, and offers another method.
- After changes arrive: widgets, reminders and alert registrations follow.
- The account screen shows the last sync, what waits, and the support code.
- A phone with data and an account with data stop at "not available yet" until T28.

**Depends on:** it connects the phone's memory (T26), its session (T25) and the server (T21).

## Definition of done

- An edit sent by one phone is on the other within ten seconds of opening it.
- The app opens and scrolls as before during a first download of 865 records.

## Acceptance and verification

- Two emulators on one account: each of the six kinds, both directions.
- Kill during a download, hotel Wi-Fi page instead of an answer, 413, storage full.
- The two traps of the storage of the phone listed in X05.

## Product QA

QA: required. Two devices on preprod, iPhone and Android, all six kinds, airplane mode.

## Likely work sites and reading

- `mobile/src/features/calendar/data/sync/startup.ts`, `mobile/src/api/query-managers.ts`
- `mobile/src/features/notifications/data/notification-sync-runtime.ts` as a model, `widgets/`, `class-reminders/`
- [X05](../../research/X05-mobile-capture-spike.md) sections 4 and 5

## Size and confidence drivers

The first ticket where every part meets.
