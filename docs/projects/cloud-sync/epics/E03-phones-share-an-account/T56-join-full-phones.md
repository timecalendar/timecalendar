---
kind: ticket
id: T56
epic: E03
status: planned
traces-to: [P01, P02, P05, P06, P09, D02, D04, D05, D10, D11]
depends-on: [T54, T55, T28, T29, T30, T17, T42]
size: L
confidence: medium
---

# T56: [timecalendar] Joining the phone: two full phones, trouble, and leaving

## Outcome

Everything the account screen offers works with the real server: joining two full devices, trouble explained, a text offered back, sign-out, other devices, deletion.

## Scope

- The sheet of T28 receives the comparison of T42 and the calendar matches of the server. "Not available yet" disappears.
- The states, the offers and the dialogs of T30 follow the real runner.
- Sign-out, sign-out of the others and deletion of T29 call the routes of T17. Returning to the same account resumes, and sends what was edited in between. Another account asks.
- The findings of the review of the group.

## Definition of done

- [Annuler] changes nothing on the phone or in the account, whenever it is pressed.
- No data of a classmate with the same timetable enters without the question.
- Every stand-in is gone from the shipped phone app.

## Acceptance and verification

- The cases 1 to 15 of [edge-cases.md](../../edge-cases.md), each as a test on real SQLite, then the main ones on two emulators.
- Keep, edit, delete, return. Keep, then another account. Put the copy back, then sign in: the sheet appears.
- Restore a text offline, and on two devices: one item.
- Second phone offline during a deletion, then back after its session ended. Second phone signed out by the first.

## Product QA

QA: required. On a local environment with two phones: second phone with the same timetable, tablet of another person, account chosen by mistake, each switch turned in the database, a session ended at the login server, widgets and reminders after "Retirer", an account deleted.

## Likely work sites and reading

- `mobile/src/features/account/`, `sync/`
- [D04](../../decisions/D04-joining-and-leaving.md), [D10](../../decisions/D10-privacy-deletion-retention.md), [screens.md](../../screens.md)

## Size and confidence drivers

Many cases, each written down. The screens and the rules exist when it starts.
