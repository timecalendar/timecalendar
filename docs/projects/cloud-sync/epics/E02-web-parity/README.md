---
kind: epic
id: E02
status: planned
traces-to: [P07, P08, D06, D08, D09]
depends-on: []
---

# E02: The website does what the phone does

## Outcome

A student who uses only the website, without an account, can hide a class, add a personal event and keep
tasks, and finds them again at the next visit in the same browser.

The owner could postpone this need without touching the phone, or ship it and never build accounts.

**Needs from [E01](../E01-reliable-calendar/README.md):** T03, T04 and T08, not the whole epic. Their server and website
parts are enough. The phone half of T04 and T08 can wait for version 4.

## Demonstration

In one browser, with the keyboard only: hide every "Sport" class, undo, hide one of them; add a dentist
appointment; write two tasks on an exam and tick one; find them in the list of tasks. Close the browser and
come back: everything is there. Do the same in two tabs at once: nothing is lost.

## Integrated QA

QA: required, on this epic, after all its tickets and repairs are merged.

| Journey | Covered by |
| --- | --- |
| A returning student with a full workspace from today's version keeps everything | T11 |
| Two tabs, one of them still running today's version | T11 |
| Hide, undo, show again, hide by subject, find a hidden class that moved | T12 |
| Personal events with and without a school calendar | T13 |
| Tasks on a class and on an event, then the class disappears | T14, T15 |
| All of it with a keyboard, a screen reader and a 390 pixel wide window, in French and English | all tickets |

Run on the production build in Chromium, Firefox and WebKit, against preprod. Journeys where a class moves or
disappears run on a local environment with the test feed of T03.

## Definition of done

- The demonstration works in the three browsers.
- The page says that the data is saved in this browser only, and no page mentions an account.
- Accessibility checks of the design system pass on every new screen.

## Tickets

- T11: Two tabs stop erasing each other ([T11](T11-web-store.md))
- T12: Hide a class on the website ([T12](T12-web-hide.md))
- T13: Personal events on the website ([T13](T13-web-events.md))
- T14: Tasks on classes and events ([T14](T14-web-tasks.md))
- T15: One list with every task ([T15](T15-web-task-list.md))
