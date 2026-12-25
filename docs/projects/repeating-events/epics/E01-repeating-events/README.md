---
kind: epic
id: E01
status: planned
traces-to: [P01, P02, P03, P04, D01, D02, D03, D04, D05]
depends-on: []
---

# E01: Repeating personal events

## Outcome

A student types a regular activity once. It shows on each date on their devices, one date can differ, and the whole can change or stop.

## Demonstration

On an iPhone: create "Basket" every Thursday until 18 December, move one practice to Friday, remove the one of the holidays, change the hour of all
the others. The website and an Android phone in the same account show the same weeks.

## Integrated QA

QA: required, on the phone (iPhone and Android) and the website, after the twelve tickets and their repairs are merged.

| Journey | Tickets |
| --- | --- |
| J1. Create weekly until a date, find it in the calendar, Home, the agenda, the search, the widget and a reminder. Make an existing event repeat, and create one every 2 weeks on Monday and Thursday, 10 times | T02, T04, T06 |
| J2. Move one date, remove another, add a task to a third, mark a fourth as an exam on the phone. Change the hour of all: the four stay as they were | T03, T05 |
| J3. Change the hour from one date on. Then delete from another date on, then set "Jamais" | T03, T05, T08 |
| J4. The same three journeys on the website, with the keyboard, at 390 and 1440 pixels, with undo | T07, T08, T09 |
| J5. Two devices offline change the same date and two other dates, then sync | T01, T03, T05, T08 |
| J6. Only if 4.0.0 leaves without series ([D04](../../decisions/D04-merged-hidden.md)). A device with it in the same account: it shows the first date, renames it, adds a task, deletes the series, and it is brought back whole | T01, T10, T04 |
| J7. A series across 25 October and 28 March keeps its hour when the phone shows the time of Paris. In another zone it shows the hour of that place | T02, T04, T07 |
| J8. Update of a phone and a browser that hold events and tasks: nothing changes. With the switch closed, no form offers "Répéter" | T01, T04, T06, T07, T09 |
| J10. Create, cut, change and remove dates without an account and without a network, then restart the app | T04, T05, T06 |
| J9. VoiceOver, TalkBack and the largest text on the form, the custom page and the question | T05, T06, T09 |
| J11. A phone and a browser without an account hold the same series, cut in two, with a changed date and a removed one. Both join one account: nothing twice, nothing lost | T10, T04, T07 |

Record the tested commits, the devices, and compare each screen with the [images](../../screens.md#images).

## Definition of done

- The ten journeys, and J6 when it applies, pass on one commit of `main`.
- The simulator of the sync runs with series, one device with the old format included, in CI.
- No screen offers "Répéter" in production before the server of T01 and T10 is there.
- The six screens of each platform pass the blind comparison of [P03](../../product.md) on the built apps.

## Tickets

- T01: The account accepts a series (`T01-contract.md`)
- T02: The dates of a rule, the same everywhere (`T02-dates.md`)
- T10: Joining and bringing back keep a series whole (`T10-joining-and-bringing-back.md`)
- T03: Changing a series without losing a date (`T03-edit-plan.md`)
- T12: Tiles, details and red buttons of the phone read better (`T12-phone-design-system.md`)
- T04: The phone shows every date of a series (`T04-phone-shows.md`)
- T05: One date, the following ones or all, on the phone (`T05-phone-changes.md`)
- T06: "Répéter" in the form of the phone (`T06-phone-form.md`)
- T11: Buttons, menus and panels of the website read better (`T11-web-design-system.md`)
- T07: The website shows every date of a series (`T07-web-shows.md`)
- T08: One date, the following ones or all, on the website (`T08-web-changes.md`)
- T09: "Répéter" in the form of the website (`T09-web-form.md`)
