---
kind: ticket
id: T09
epic: E01
status: planned
traces-to: [P08, D06, D09]
depends-on: [T03, T08, T52, T58]
size: L
confidence: medium
---

# T09: [timecalendar] A task follows its class, and never disappears

## Outcome

A task stays on its class when the school moves or recreates it. When the class cannot be found, the task is listed under "Tâches sans cours" with the name and date it had, and can be attached to another class.

## Scope

- Existing tasks receive the copy of their class before the next refresh replaces the timetable. The import from the old
  Flutter app fills it too.
- Class details, tile badges, Home and the task list use the function of T08.
- Every edit of a task goes through the write function, also those made from the repository of personal events. Positions
  allow an insertion between two tasks. A run of equal positions is spread when needed.
- "Tâches sans cours" in the task list, with a way to attach a task to a class and to undo it. Texts from [screens.md](../../screens.md).
- Tasks saved earlier whose class is already gone appear there without a name. Their `owner` is `{ "classId" }`, the third form of [design.md](../../design.md).
- Counts of tasks found by each rule and not found, in the existing local diagnostics. Nothing leaves the phone.

**Depends on:** the columns and the write function of T52, and the function of T08 on the phone (T58). Its product QA uses the
test feed of T03.

## Definition of done

- Every task in the database is reachable from a screen.
- An update from the previous preview build keeps every task. Going back and updating again keeps them too.

## Acceptance and verification

- The table of cases of T08, run through the repository on real SQLite.
- The data move on a database with 500 tasks, run twice, and after an import from the old Flutter app.

## Product QA

QA: required, because it moves data students already have. On a local environment: a database of the previous build holding tasks, updated to this version, then the test feed moves, recreates and cancels their classes.

## Likely work sites and reading

- `mobile/src/features/event-checklists/data/repository.ts`, `owner-uid.ts`
- `mobile/src/features/tasks-hub/data/selectors.ts`, `ui/`
- `mobile/src/features/calendar/data/sync/repository.ts:58`, `mobile/src/features/legacy-migration/`
- [X02](../../research/X02-event-identity.md) sections 2 and 4

## Size and confidence drivers

Rules tested on 98,094 real versions. The surface is wide: details, tiles, Home and the list.
