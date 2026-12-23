---
kind: ticket
id: T08
epic: E01
status: in-progress
traces-to: [P07, P08, D06, D09]
depends-on: [T04]
size: M
confidence: high
---

# T08: [timecalendar] One function finds a class after the school changed it

## Outcome

Phone and website give the same answer to "which class of today's timetable is this one?", or say that it cannot be found.

## Scope

- The five rules of [D06](../../decisions/D06-class-identity.md) in `client-core/`, with the shape of the copy of a class and of a mark on a class.
- When several marks match one class, each field comes from the closer rule, then from the smaller key. The function returns every record that matches, because a change applies to all of them.
- The fingerprint of a class, the key of a mark: trimmed id, title key and start in UTC to the second. A table of examples freezes it, because a change would rename records in every account.
- A table of cases that the package and the website run.
- Fast enough for 500 edits over 5,000 classes, measured on a computer. The target on the reference phone is in the remaining step.
- A command that fetches the public histories listed in [the notes of X02](../../research/X02-event-identity/README.md) at fixed commits into a temporary folder, replays them, and prints edits followed, lost and wrongly attached. The files are never committed.

**Depends on:** it lives in the package of T04.

## Definition of done

- On these histories, no result is worse than the content-first rows of [X02](../../research/X02-event-identity.md) section 4.3: Hyperplanning 58 lost and 0 wrong of 62,821, ADE 0 and 6 of 7,718, CELCAT with one group 0 and 0 of 1,024, CELCAT with parallel groups 50 and 60 of 1,901. Each wrong one is listed with its reason.

## Acceptance and verification

- The table: same id, moved, retitled, recreated, twin, id reused for another class, cancelled then back, moved by 120 and 121 days, two marks that match one class with different fields, two classes with one id in two calendars.
- Numbers of the replay in the pull request.

## Remaining step: the phone

Waits for the owner to say that version 4 is out. The ticket is complete only after it.

- The phone runs the table of cases in its own tests.
- 500 edits over 5,000 classes take less than 20 ms on the reference phone.

## Product QA

QA: deferred-to-epic E01. No screen uses the function yet. T09 and T10 exercise it.

## Likely work sites and reading

- [X02](../../research/X02-event-identity.md) sections 2, 4.3 and 12, and the replay code in `research/X02-event-identity/`

## Size and confidence drivers

A pure function whose results are known.
