---
kind: epic
id: E02
status: in-progress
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

## Definition of done

- Both demonstrations work.

## Tickets

- T03: An imported link cannot reach our own network ([T03](T03-safe-import.md))
- T04: The nightly phone journeys pass again ([T04](T04-device-tests-green.md))
