---
kind: ticket
id: T04
epic: E02
status: done
traces-to: [P02]
depends-on: []
size: M
confidence: low
---

# T04: [timecalendar] The nightly phone journeys pass again

## Outcome

The three existing journeys on a phone pass every night on iOS and Android, so that a red night means a fault.

## Scope

- Find why iOS stops at `E2E Imported Lecture` and Android at `Add an event`, and correct the cause. A longer wait is not
  a correction unless the cause is a wait.
- If the app is at fault, correct the app with a unit test.

## Definition of done

- Three manual runs in a row pass on both platforms for one commit.

## Acceptance and verification

- `ci-mobile-e2e` started by hand on the branch, three times.
- The videos and logs of the failures before the correction are linked.

## Product QA

QA: required, on the Calendar screen: the Agenda view, and the view with no timetable. The tests found two faults of the app,
which this ticket repairs.

## Likely work sites and reading

- `mobile/.maestro/01-fresh-user-import.yaml`, `02-personal-event.yaml:5`, `mobile/e2e/README.md`
- `mobile/src/features/calendar/ui/calendar-screen.tsx`, the add button and the import prompt
- `.github/workflows/ci-mobile-e2e.yml`, runs of 2026-12-21 and 2026-12-22
- [R11](../../../cloud-sync/research/R11-testing-rollout.md) section 3.6

## Size and confidence drivers

The last pass was on 2026-11-16. **Probable cause on Android since 2026-12-11:** the journey starts with an empty app, and
#677 hides the add button while the import prompt shows. On the night of 2026-12-22 the import journey passed on Android,
and iOS was cancelled. The cause on iOS, and the one on Android before that date, are unknown.

## Result

Merged as `5a3816068` (#724), 2026-12-25. Three runs in a row passed on both platforms on `fae40f324`, each journey at its
first attempt: [1](https://github.com/timecalendar/timecalendar/actions/runs/51700527172),
[2](https://github.com/timecalendar/timecalendar/actions/runs/51715177923),
[3](https://github.com/timecalendar/timecalendar/actions/runs/51730764956).

- The tests found two faults of the app, now repaired: the Agenda did not open on today, and the import card could stay
  invisible when the phone removes animations.
- They were also out of date about two deliberate changes, "Up next" in front of the next event (#617) and the import card in
  the place of the add button (#677).
- The app could freeze at start on the emulator. #736 repairs it.
- A typed text arrived damaged twice on iPhone. The journeys now type it again. This was verified on Android, and the three
  counted runs did not need it. The cause is unknown (see the residual risks of the
  [project](../../README.md#residual-risks-and-caveats)).
- The failed runs before the correction are linked in #724. The workflow keeps screenshots and logs for 7 days, and no video.
