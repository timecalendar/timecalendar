---
kind: epic
id: E02
status: planned
traces-to: [P02]
depends-on: []
---

# E02: The launch is safe and true

## Outcome

The server that v4.0 needs can go to production: nobody can delete a calendar that others use, an imported link cannot
reach our own network, and the phone tests tell the truth again.

## Demonstration

1. A phone and a browser hold one calendar. The phone removes it. The browser still opens it.
2. Import of a link that leads to a private address is refused with the usual message.
3. The three phone journeys pass at night on iOS and Android.

## Integrated QA

QA: required, on this epic, after its tickets are merged.

| Journey | Covered by |
| --- | --- |
| One calendar on a phone and on the website: remove on one, refresh on the other, both ways | T03 |
| Import of three real school links, one of them with a redirect, then a refresh | T04 |
| A new student imports a timetable, adds an event and restarts the app | T05 |

Run on preprod with an Android emulator and the website.

## Definition of done

- The three demonstrations work.
- The privacy policy and `mobile/store/data-safety.md` describe the same behaviour as the server.

## Tickets

- T03: Removing a calendar never takes it away from somebody else ([T03](T03-shared-calendar-removal.md))
- T04: An imported link cannot reach our own network ([T04](T04-safe-import.md))
- T05: The nightly phone journeys pass again ([T05](T05-device-tests-green.md))
