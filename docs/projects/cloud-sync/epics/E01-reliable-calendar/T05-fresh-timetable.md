---
kind: ticket
id: T05
epic: E01
status: done
traces-to: [P08, D12]
depends-on: []
size: S
confidence: high
---

# T05: [timecalendar] Opening the app again shows an up-to-date timetable

> Goes before version 4 and ships in 4.0.0 (owner, 2026-12-23). Delivered by the run of
> [Before version 4](../../../v4-launch/README.md).

## Outcome

A student who comes back to the app after 15 minutes or more sees the current timetable without a restart, and the button that fetches it is called "Actualiser".

## Scope

- The phone refreshes on return when the last success is 15 minutes old or more. A failed attempt keeps today's rule of 5 minutes.
- The website does the same when its tab becomes visible.
- "Synchroniser" becomes "Actualiser" everywhere it means the school's timetable, in French and English, privacy pages included when they name the button.
- A test forbids the word in the two translation files, except in a list of allowed keys.

## Definition of done

- A return after 14 minutes sends nothing. After 15 minutes it sends one request.

## Acceptance and verification

- Tests with a false clock on both apps.
- The number of requests during a day of simulated use is given in the pull request.

## Product QA

QA: required. Phone and website, return after 15 minutes, with and without network.

## Likely work sites and reading

- `mobile/src/features/calendar/data/sync/startup.ts:9`
- `web/src/modules/calendar/business/useCalendarSync.ts`, `web/src/locales/fr/calendar.json:96`
- `mobile/src/i18n/locales/fr.json`

## Size and confidence drivers

One rule on each side and texts.

## Result

Merged: the website with #729 (`33eeb5ebd`, 2026-12-23) and the phone with #730 (`40dec371c`, 2026-12-24). The website was
checked in a browser whose clock was moved by a script (`a409fa74`). The phone was checked on an Android emulator, with a moved
clock and with real waits (`b15a00d3`). Both send nothing after 14 minutes and one request after 15. An iPhone was not tested.
