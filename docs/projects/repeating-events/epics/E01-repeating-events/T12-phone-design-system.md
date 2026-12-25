---
kind: ticket
id: T12
epic: E01
status: planned
traces-to: [P03, D05]
depends-on: []
size: L
confidence: high
---

# T12: Tiles, details and red buttons of the phone read better

## Outcome

On the phone, a tile shows the whole room, the details of a class read like those of the system's calendar, and what deletes has the red of the system. The screens of the series are built on these parts.

## Scope

- Every line of [the phone table](../../design-system.md#phone-what-the-whole-app-gets-t12), with the system it names, and nothing of the series.
- The part that each one replaces is deleted, and its uses move to the new one.
- The rule of each part next to the component: when to use it.

**One pull request per group of lines,** so that each can be taken back: the red and the lone action, the tiles, the details and tasks, the dialogs and fields. The letter spacing and the weight
of the labels come last, alone, and are the first to drop.

The tiles, Home and the tasks wait for the pull requests of Cloud sync named in the [roadmap](../../roadmap.md#what-may-be-merged-when).

## Definition of done

- No screen keeps its own copy of a part of the table.
- Each pair of text and ground has a contrast of at least 4.5 to 1, in both themes.

- On the details on Android, what two judges or more asked for: the tasks stand apart from the facts above them, a task that is done has a filled circle, its circles and "Ajouter une
  tâche" have one color, and the rows follow one rhythm, with the rule a little further from the time than on the images.

## Acceptance and verification

- Pictures before and after of each screen of the last column of the table, in both themes, on iPhone and Android, in the pull request.
- The account, one calendar, one subject and the search, looked at on an iPhone simulator with the new red.
- A tile with "Bâtiment Paul-Langevin, amphithéâtre A", at the normal and at the largest text: no word is cut in the middle.
- Android at the largest text: the lines of a tile are as tight as at the normal size, and the circle of today is whole. Today the height of the lines grows without the limit that the letters have.
- The controls that move the days are still found by VoiceOver and TalkBack.
- The calendar scrolls as before, measured with the tools of `mobile/perf/`.

## Product QA

QA: required. Day, week, agenda, Home and details with a real timetable, on both systems.

## Likely work sites and reading

- `mobile/src/design/`, `mobile/src/features/calendar/ui/`, `mobile/src/features/event-checklists/`, `mobile/src/features/home/`
- The [images](../../screens.md#images) of the mockups

## Size and confidence drivers

Each change is small. They move the tiles of every class.
