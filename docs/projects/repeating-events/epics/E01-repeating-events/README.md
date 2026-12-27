---
kind: epic
id: E01
status: done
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

## Result of the QA

2026-12-27. The website was played on `a61310064` and, for what changed after, on `7d78fa5d1`. The phone was played on `a61310064` and `85b37458f`, in release builds: an Android 14 emulator and an
iPhone 17 Pro simulator with iOS 26.5. The clock was set to 14 October 2026.

**Everything that was played passes, except one display fault on iPhone. No date, note or task was lost, doubled or put in the wrong place in the data.** Between the two commits of the phone, only #1049 and #1056 changed the app. On the iPhone,
two readings of the agenda after a new start lacked 15 October. Played again on `e04fd95f4`: the date is there in 6 openings of 6. After a new start through a link, the agenda first shows its oldest days
for 0.5 to 1.5 seconds, then goes to the right day. J6 does not apply. J5 and J11 used a real server, a browser and the code of the phone without its screens:
16 cases of 16.

| Found | Repair |
| --- | --- |
| Website: the first event added without a network showed an error, "Répéter" was missing without a network, a line of the end and a date were cut on a phone | #1057, played again |
| iPhone: with the keyboard open, the line "Répéter" could be drawn out of its place and look empty | #1061 |
| iPhone: the sign of the repetition cut a short title of the week ("Escalad / e") | #1065 |
| iPhone: the name of the − / + control was read twice | #1061 |

Left as it is, new, on `e04fd95f4`: on iPhone, with the keyboard open, the − / + control is drawn too low while it passes just under the title bar. At the normal text it is 8 to 12 points too low, whole and
inside its card. At the largest text it left its card in 3 tries of 4, and the row showed no buttons until the next small scroll. No value changes. It is repaired before the phone opens ([#1073](https://github.com/timecalendar/timecalendar/issues/1073)).

Left as they are, older than this project: on the website, the buttons of the details cannot be reached with the keyboard while a message shows, about 5 seconds. On iPhone, the week can open at midnight
after a calendar link. On both phones, "À venir" can stand on a far date in the agenda.

**Not played:** listening with VoiceOver or TalkBack, a real phone, an iPad, the widget on a home screen, the reminders on iPhone, a small iPhone, airplane mode on iPhone (the server was stopped instead), Safari and Firefox by hand, the update from the versions of the stores.

### Comparison on the built apps

Blind, three judges, median of eight notes out of ten, ours then the reference. In brackets, how many judges put ours first.

| Screen | Website, Google Calendar | Android, Google Calendar | iPhone, Apple Calendar |
| --- | --- | --- | --- |
| Form | 8.14 / 7.74 (3) | 8.11 / 7.94 (3) | 8.38 / 8.39 (2) |
| Menu of the repetition | 8.53 / 7.80 (3) | 8.68 / 7.54 (3) | 8.31 / 8.24 (3) |
| Custom repetition | 8.47 / 7.05 (3) | 8.57 / 7.90 (3) | 8.55 / 8.03 (3) |
| End | 8.30 / 7.16 (3) | 8.11 / 7.91 (3) | 8.19 / 8.36 (1) |
| Details | 8.33 / 7.62 (3) | 8.19 / 8.54 (0) | 8.24 / 7.89 (3) |
| Question before deleting | 8.70 / 7.10 (3) | 8.82 / 7.58 (3) | 8.44 / 7.38 (3) |
| Calendar | 8.25 / 7.88 (3) | 8.15 / 8.22 (1) | 8.10 / 8.19 (0) |

[P03](../../product.md) names six screens, without the calendar. The website passes on six, Android on five, iPhone on four. The details on Android are behind mostly because a tap on the place does not open a
map. The end on iPhone was judged before "Jusqu'au dernier cours" was made to look pressable (#1061). The form on iPhone is behind by 0.01. The calendars of both phones are behind because a long place is cut
in the middle of a word, on classes too. The map and the cut places are proposed to the owner.

## Definition of done

- The ten journeys, and J6 when it applies, are played on `main`, and what changed after is played again. What does not pass or was not played is written in the result. What must be right before a switch
  opens is under [After delivery](../../roadmap.md#after-delivery).
- The simulator of the sync runs with series, one device with the old format included, in CI.
- No screen offers "Répéter" in production before the server of T01 and T10 is there.
- The six screens of each platform are compared on the built apps, and the owner receives those that do not pass [P03](../../product.md).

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
