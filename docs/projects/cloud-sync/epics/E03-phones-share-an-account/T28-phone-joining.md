---
kind: ticket
id: T28
epic: E03
status: planned
traces-to: [P01, P02, P05, D04, D05]
depends-on: [T27]
size: L
confidence: medium
---

# T28: [timecalendar] Joining a full account adds, and never replaces without saying

## Outcome

A phone with data that signs in to an account with data asks one question with names and counts. The student adds, does not add, or cancels, and can compare what differed.

## Scope

- The account is downloaded beside the data of the phone and compared. Only calendar tokens leave the phone before the answer.
- The sheet with its variants, the list of differences, all from [screens.md](../../screens.md).
- One transaction for the result, with the copy of the phone's data, in tables that sync never reads. It is erased at the first start after 30 days, also on a restored phone.
- The same school calendar becomes one, and the rows of the phone move to it.
- The old Flutter import must have finished first.

**Depends on:** it completes the joining started in T27.

## Definition of done

- [Annuler] changes nothing on the phone or in the account, whenever it is pressed.
- No data of a classmate with the same timetable enters without the question.

## Acceptance and verification

- The cases 1 to 15 of [edge-cases.md](../../edge-cases.md), each as a test on real SQLite.
- Kill at each step.
- No space left for the copy.

## Product QA

QA: required. On preprod: second phone with the same timetable, tablet of another person, account chosen by mistake.

## Likely work sites and reading

- `mobile/src/features/calendar-sources/data/user-calendars/`
- [D04](../../decisions/D04-joining-and-leaving.md), [A04](../../research/A04-attack-independent.md) attack 1

## Size and confidence drivers

Few screens, many cases. The rules are written and the core is tested in T42.
