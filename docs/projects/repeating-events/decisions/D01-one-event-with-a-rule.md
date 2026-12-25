---
kind: decision
id: D01
status: approved
traces-to: [P01, P04]
---

# D01: A series is one event with a rule, and its dates are computed

## Context and evidence

A weekly practice over a school year is about 40 dates, and a series without an end has no last one. The phone and the website already
show an event from one record, and the account limits a student to 10,000 records.

The dates must be the same on three systems. The student may be in another time zone than the event, and France changes its clocks
twice a year: a practice at 18:30 stored as an instant plus seven days would move to 17:30 in October.

A prototype of the calculation, made for the mockups, gives the right dates across the changes of hour, for the 31st, 29 February, nights, several days a
week and ranges far from the start.

## Choice

- **One record holds the first date and the rule** (`time` and `repeat`, see [design.md](../design.md#data-and-contracts)). No other date is stored.
- **The rule has its own first day,** `from`. The hours come from `time`. An old app can move `time` to another day without moving the
  days of the rule. `shift` remembers by how many days the student moved the series, so each date keeps its name ([D02](D02-a-changed-date-is-an-event.md)).
- **The rule is structured data,** not the text of the calendar standard. Every combination it allows can be made on our screens.
- **Weeks are counted from Monday** in every language: every 2 weeks on Monday and Thursday, from Thursday 15 October 2026, goes on with 26 and 29 October.
- **It counts in days on the clock of its zone.** The zone is the one the student sees when creating the event, and is stored with the rule. The hour
  of the start and of the end is kept on that clock.
- **The end is one day,** `until`, or nothing. "10 times" is a way to type it: the form computes the tenth date, shows it, and saves that
  day. Reading a month never needs to count from the beginning.
- **Limits of the form:** every 1 to 99, 1 to 365 times, and a last day in 2199 at most. A number of times that goes beyond is refused with a message.
- **A single day of the week is not stored.** It is the day of `from`. `weekdays` exists only for two days or more.
- **The start is always a date of the series.** When the student picks days that do not include the day of the start, the form moves the
  start to the first picked day after it and says so. The same happens when the days are changed later, and when the start of a new event is moved to a day that is not picked.
  On an event that already repeats, such a day is for the open date only ([D03](D03-this-following-all.md)).
- **The function lives in `client-core/`** and is pure. The time zone conversion lives next to it, so the three systems share it.

## Options considered

| Option | Why not |
| --- | --- |
| Create the 40 events | Works in old apps. Changing the hour means 40 changes to merge between devices, a series without an end is impossible, and search and lists show 40 lines |
| Store the text of the standard, `RRULE:FREQ=WEEKLY;BYDAY=TH` | Allows hundreds of rules that no screen of ours can show or edit. Needs a parser on the server and in both apps. A structured rule converts to it at any time |
| Use the `rrule` package in the apps | Far more than the four units we offer, its own ideas about time zones, and dates in the zone of the device. It serves as a check in our tests |
| Store the number of times | Two ways to say the end. A date removed or a series cut in two makes "10 times" ambiguous |
| No stored zone, always the zone of the display | A practice in Lyon would move when the student spends a week in London, while the classes around it stay right |

## Tradeoffs and consequences

- Every place that lists events must ask for the dates. The phone has about eight direct readers and the website one list for everything: all move to three shared reads.
- An app that does not know the rule shows one date ([D04](D04-merged-hidden.md)).
- When the student reopens an event created with "10 times", the form shows its last date.

## Approval

- D01: approved by advisor (Claude Opus 5.6 xhigh, task repeat-gate-design-r1, round 1), 2026-12-24, verdict
  `approve_with_edits`, all edits applied; mandate: stage `roadmap`; evidence body sha256 `41eeca637320` (without this section)
- D01, amendment (a day that is not picked, once it repeats): approved by advisor (Claude Opus 5.6 xhigh, task repeat-gate-t03-readings, round 1), 2026-12-25, verdict
  `approve_with_edits`, all edits applied; mandate: "hey can we go further and auto until the end this project"; evidence body sha256 `1f0ff30a1880` (without this section)
