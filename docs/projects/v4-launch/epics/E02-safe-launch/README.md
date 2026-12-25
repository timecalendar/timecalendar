---
kind: epic
id: E02
status: done
traces-to: [P02]
depends-on: []
---

# E02: The launch is safe and true

## Outcome

An imported link cannot reach our own network, and the phone tests tell the truth again.

## Demonstration

1. Import of a link that leads to a private address is refused with the usual message.
2. The three phone journeys pass at night on iOS and Android.

## Integrated QA

QA: required, on this epic, after its tickets are merged.

| Journey | Covered by |
| --- | --- |
| Import of three real school links, one of them with a redirect, then a refresh | T03 |
| A new student imports a timetable, adds an event and restarts the app | T04 |

Run on preprod with an Android emulator and the website. On the website, at least one of the three links goes through the
iCal tab without a school.

**Result, 2026-12-25: pass.**

- Links, on preprod with the website, 2026-12-24: a direct link, one with a redirect and one that begins with `webcal`, all
  through the iCal tab without a school. Each was imported, stayed after a reload, came back in full after a refresh, and was
  removed. A link to a private address is refused with the usual message.
- The new student, on an Android emulator against preprod with the app of `d01898ef4`, which is `main` at `20d769499` with test
  files and a workflow change only: choose a school, follow its
  guide, import a link, add an event, stop the app and open it again. The two imported classes and the event are still
  there ([run](https://github.com/timecalendar/timecalendar/actions/runs/51747838195))
- Demonstration 2: three runs in a row pass on iOS and Android, started by hand
  ([1](https://github.com/timecalendar/timecalendar/actions/runs/51700527172),
  [2](https://github.com/timecalendar/timecalendar/actions/runs/51715177923),
  [3](https://github.com/timecalendar/timecalendar/actions/runs/51730764956)). The first night with the correction passes on
  both too, each journey at its first attempt
  ([run](https://github.com/timecalendar/timecalendar/actions/runs/51771918265), `11677ad56`)
- Not covered here: a real phone, and the student journey against preprod on an iPhone.

## Definition of done

- Both demonstrations work.

## Tickets

- T03: An imported link cannot reach our own network ([T03](T03-safe-import.md))
- T04: The nightly phone journeys pass again ([T04](T04-device-tests-green.md))
