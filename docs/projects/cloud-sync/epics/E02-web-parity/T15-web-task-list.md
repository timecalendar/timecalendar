---
kind: ticket
id: T15
epic: E02
status: planned
traces-to: [P07, D09]
depends-on: [T14]
size: M
confidence: high
---

# T15: [timecalendar] One list with every task

## Outcome

One page lists every task by date and ends with the tasks whose class disappeared, which can be attached to another class.

## Scope

- Tasks by date, then "Tâches sans cours" with the old name and date.
- Tick, open the class, attach to another class, undo.
- No filter and no quick add.

**Depends on:** it lists the tasks of T14.

## Definition of done

- Every task in the browser is reachable from this page.

## Acceptance and verification

- Store test: the page and the database hold the same number of tasks in every case of the table.
- Story and Playwright journey for a class that disappears.

## Product QA

QA: deferred-to-epic E02. A new page that reads data already checked, exercised by the journey on classes that disappear.

## Likely work sites and reading

- `mobile/src/features/tasks-hub/data/selectors.ts` for the order
- `web/src/modules/calendar/components/SubjectsManagerSheet/` as a model

## Size and confidence drivers

Mostly display. If the project grows, keep only the part "Tâches sans cours".
