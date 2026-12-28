---
kind: epic
id: E01
status: planned
traces-to: [P02, P06, P08, P09, D02, D03, D04, D05, D06, D09, D11, D12]
depends-on: []
---

# E01: The calendar is more reliable for everyone

## Outcome

A student who never opens an account gets a better app: tasks follow a class the school moves, nothing
disappears without a word, removing a calendar on one device leaves it on the others, and the timetable is up to date when
the app is opened again.

This need stands alone. It would be worth doing if accounts were never built.

## Demonstration

1. The school moves a class to another day, and gives another class a new id. The task and the exam mark of each one
   follow it.
2. The class is cancelled. Its task appears under "Tâches sans cours" with the old name and date, and can
   be attached to another class.
3. The app stays open in the background for 20 minutes. It shows new classes when it comes back.
4. A phone and a browser hold one calendar. The phone removes it. The browser still opens it.

## Integrated QA

QA: required, on this epic, after all its tickets and repairs are merged.

| Journey | Covered by |
| --- | --- |
| Classes moved, retitled, recreated, or cancelled then back, one change for each class, with a task, an exam mark and a hidden mark. Then one class changed twice: its task is under "Tâches sans cours", its exam under "Examens sans cours", and nothing else is hidden | T09, T10, T02 |
| An update from the previous version with real data, a return to it, and the update again | T52, T09, T10 |
| One calendar gone among five | T49 |
| One calendar on a phone and on the website: remove on one, refresh on the other, both ways | T49 |
| Return to the app after 5, 15 and 60 minutes, online and offline | T05 |
| The same exam titles on phone and web | T04, T58 |

Run on an iPhone simulator, an Android emulator and the website. Journeys where the school changes its
timetable, or where a calendar is gone, run on a local environment with the test feed of T03. The
others run on preprod. Imports of Hyperplanning, ADE and
CELCAT files must behave as before.

## Definition of done

- The four demonstrations work: 1 and 2 on a local environment, 3 and 4 on preprod with a preview build.
- The privacy policy and `mobile/store/data-safety.md` describe the removal of a calendar as the server does it.
- The phone journeys of the night passed twice in full, and once more in full on `main` after the last repair.
- The journeys of the Flutter app still pass against the server.
- No edit is lost in an update from the Flutter app, or from the previous preview build, with a full database.

## Tickets

- T02: Installed versions and saved edits survive a change of the server ([T02](T02-old-apps-keep-working.md))
- T03: A renumbered timetable no longer sends false alerts ([T03](T03-exact-change-alerts.md))
- T04: Phone and website recognise the same exams and the same subjects ([T04](T04-shared-rules.md))
- T05: Opening the app again shows an up-to-date timetable ([T05](T05-fresh-timetable.md))
- T08: One function finds a class after the school changed it ([T08](T08-find-class-again.md))
- T09: A task follows its class, and never disappears ([T09](T09-task-follows-class.md))
- T10: Hidden classes and exam marks follow their class ([T10](T10-marks-follow-class.md))
- T49: A calendar never disappears without a word ([T49](T49-shared-calendar-removal.md))
- T52: The phone database is ready for everything that follows ([T52](T52-phone-database.md))
- T58: The phone uses the shared rules ([T58](T58-phone-shared-rules.md))
