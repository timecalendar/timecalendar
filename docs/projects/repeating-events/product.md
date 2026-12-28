---
kind: product
status: approved
decision: go
---

# Repeating personal events: product

## Problem and evidence

A personal event happens once. A student whose basketball practice is every Thursday types it again each week, or stops
using the app for it.

Labels: **observed** (counted in our own data or read in the code), **inferred** (our reading).

- About 103 of 2,350 people who wrote to us between September 2022 and December 2026 asked for it, 42 of them since
  September 2025. It ties for first place with subject colours, which version 4 already has (observed, counted before this project: keyword search, then
  each match read. Neighbouring requests are not counted. About 435 of the 2,650 messages were stored cut at 200 characters, so the count is a low estimate).
- What they want to add (observed, paraphrased): sport every Thursday evening, a weekly course missing from the school's
  timetable, an option or a minor, an internship on given days between two dates, something "every week until December" or
  "for so many weeks". Weekly is by far the most common. A few mention every day, every month or every year.
- Several say that it is what the app lacks most, and that they enter each date by hand today (observed).
- Google Calendar and Apple Calendar have both done this for years. Students know how it works (inferred).

**What weakens it.** People who write are not all students: 103 requests are 4% of those who wrote, not of those who use the
app. Our server counts active users in total and nothing about what they add, and we add no statistics for this.

## Users and desired outcomes

The user is a student, in secondary school or university, mostly in France, with one to three regular activities next to
their classes. They add them in September or at the start of a semester, usually on the phone (inferred).

### P01. Typed once, shown on every date

**Outcome:** the student adds an event, says that it repeats, and finds it on each date everywhere the app shows events.

**Acceptance evidence:**

- From the filled form of an event, "every week" takes at most two taps on the phone and two clicks on the website.
- An event every Thursday at 18:30 shows at 18:30 in the calendar, on Home, in the agenda, the widget and the class
  reminders, before and after the clocks change in October and March.
- The search and the list of exams show a series once, at its next date. The list of personal events keeps it under
  "upcoming" while a date is left.
- Every day, every week, every two weeks, every month, every year, and a choice of one's own ("every 3 weeks, on Tuesday and
  Friday") give the same dates on iPhone, Android and the website, checked by one table of examples.
- "Every week until 18 December" and "10 times" both work, and the student reads the last date before saving.

### P02. One date can differ

**Outcome:** a cancelled practice or one moved to another hour is corrected on that date, and the rest stays.

**Acceptance evidence:**

- Changing or deleting an event that repeats asks what it applies to: this event, this one and the following ones, or all.
- Nothing is saved or removed before the student has chosen. When only one answer is possible, the form says before saving what will change, and removing
  dates always asks. A task or an exam mark belongs to the date on screen, without a question. The website offers undo afterwards, as it does for a simple event.
- A date changed alone keeps its own hour, place or note when the rest of the series is changed later.
- The tasks of one practice show on that practice only. Removing a date removes its tasks, and the question says so.
  When a change of the rule leaves out a date that has tasks or that was changed, that date
  stays as an event of its own, with its tasks, and the question says so.
- The three answers are the same on iPhone, Android and the website. On the first date, "this one and the following ones"
  is not offered, because it means all. On the last one neither, because it means this one.

### P03. It feels like the phone it runs on

**Outcome:** on an iPhone it works like Apple Calendar, on Android like Google Calendar, on the website like a good web
calendar.

**Acceptance evidence:**

- The design lists each control of the journey with the system component it uses on iPhone and on Android: the menu, the
  sheet, the date picker, the confirmation. A control drawn by us needs a written reason.
- Six screens are compared: the form with its repeat line, the open choices, the custom rule, the end, the question about
  which dates, and the details. The references are Apple Calendar on iPhone, Google Calendar on Android and on the web, and
  one more calendar on each. Same content, size and language, in light and dark, where we can capture the reference
  ourselves, as with Apple Calendar. Google Calendar asks for an account, so its pictures are published ones: other events,
  sometimes in English or some years old, and rarely in dark. Our event then holds what a student could really write.
- Three judges of different makers score them without knowing which is ours. On each screen, our median is at least the one of
  Apple Calendar on iPhone, and of Google Calendar on Android and on the web. The mockups pass this before the roadmap is
  ready, except the details on Android, and the built app passes it on every screen.
- The details on Android do not pass yet: 7.5 against 8.6 after four rounds, and 7.4 against 8.6 with a place only. The page
  is built with the design of the fourth round and compared again on the built app. If it is still behind, the owner decides
  before the switch of the phone opens.
- On the built apps, 2026-12-27, three screens are behind: the details on Android (8.19 against 8.54), the end on iPhone (8.19 against 8.36) and the form on iPhone (8.38 against 8.39). There is no other
  round of design. The owner decides with these scores before the switch of the phone opens.
- A recording on an iPhone simulator and an Android emulator shows what an image cannot: opening and closing by gesture, the
  back button of Android, the keyboard, and nothing typed lost on the way.
- The whole journey works with a screen reader, with a keyboard on the website, and with large text.

### P04. A series follows the student, and nothing is lost

**Outcome:** with an account, a series is the same on every device. An app that does not know repetition never erases the
rule, the removed dates or the changed dates.

**Acceptance evidence:**

- The random scripts of the sync also create, change, cut and delete series, with a device that does not know repetition among
  them, and end with every device identical.
- If a public version without series can sign in: two devices of one student, one updated and one not, exchange a series for a week of edits. The updated one still has its
  rule, its removed dates, its changed dates and the tasks of each date.
- Two updated devices without a network each remove or change another date of one series. After they sync, both changes are
  there.
- If a public version without series can sign in: there, changing the hour or deleting the event applies to the whole series. A series
  deleted there can be brought back from an updated device that had it, for 30 days, with its tasks. If this costs more than one ticket, it
  comes back to this gate.
- Existing personal events are untouched by the update.

## Appetite and constraints

About eight tickets, in one epic. If the roadmap needs more than twelve, the scope is cut before anything is built.

Cut in this order: "until the last class" as an end, every N days, months or years, then the number of times, then every year. Never cut: the three answers about
which dates, the phone and the website together, and the sync.

- **It never delays 4.0.0.** The code is merged as it is built, hidden, and 4.0.0 contains it if it is ready before the team
  test starts. Otherwise the feature comes in an update. Nothing unfinished is visible.
- **The target is the end of August 2027,** because students add their activities in September.
- **The website offers repetition first, and the phones with version 4.** Accounts are closed until version 4 is in the stores,
  so what a student repeats on the website stays in that browser: no phone can show half of a series.
- Works in full without an account and without a network.
- No new permission, no school data involved, no statistics added.
- French and English, `vous`, no exclamation mark.

## Scope

- **Repeat:** never, every day, Monday to Friday, every week, every 2 weeks, every month, every year, or custom: every N days, weeks, months or
  years, with the days of the week for weeks.
- **End:** never, on a date, or after a number of times. On a date, one press proposes the day of the last known class.
- **Reading it:** the details say the rule in words, "Tous les jeudis, jusqu'au 17 décembre 2026". The list of personal
  events shows a series once, with its rule.
- **Changing and deleting** one date, that date and the following ones, or all of them.
- **An existing event** can start to repeat, and a series can stop.

A trip of several days is already possible: an event has a start and an end date. An internship on Monday, Tuesday and
Wednesday between two dates is "every week, on those days, until".

Two neighbours were asked for by a few people each and stay out:

- **Copying an event.** Most of the need disappears with repetition. What remains is a small button that can be added at any time.
- **Picking several dates at once** for an irregular activity. One request. Repeating, then moving one date, covers part of it.

"The third Tuesday of the month" is also left out. Nobody asked, and it makes the custom screen harder for everyone.

## Assumptions and unknowns

- Students know "this event, the following ones, all" from other calendars. The mockups test the words, no real student has yet.
- Weekly needs to be one choice in a list, and the rest one level deeper. The order follows the messages.
- We do not know how many series a student will have. We test with 60 per student, each lasting years, as a limit and not as a forecast.

## Alternatives

| Option | Why not |
| --- | --- |
| Do nothing | Tied for the first request of the messages, and the workaround is to type each date by hand |
| Weekly only | Covers most messages in one switch. The internship and "every two weeks" remain, and changing or removing one date is the larger half of the work in both cases |
| Import the student's Google or Apple calendar | Asks for a permission or an account, and the student must keep two calendars. Can exist next to this one day |
| Copy the event N times | Looks simple, then changing the hour means changing 30 events |

## Risks and kill criteria

- **An edit applied to the wrong dates** is the worst outcome: a student misses something. The choice is always explicit, and
  each path has a test on real dates.
- **Too many choices in a form that is simple today.** An event that does not repeat must gain one line, and no step.
- **Stop and rethink** if a series cannot be stored without a change that breaks an app already installed, or if it needs a
  question to the student about versions between devices.

**After the release,** we read the messages once, at the end of the first September and October in which everyone can have
this version, and compare with the same months of the two autumns before:

| People | September 2025 | October 2025 | September 2026 | October 2026 |
| --- | --- | --- | --- | --- |
| Asked for repeating events | 10 | 4 | 4 | 1 |
| Wrote to us, on any subject | 125 | 33 | 82 | 21 |

These are minimums, and too small to show a trend: 4 people against 1 proves nothing. So the check is made of messages that are read, not of a percentage:

- No report of an event on a wrong date is open.
- Each student who still asks while using a version that has it is a failure to understand: they did not find it, or it lacks what they need. Three of them
  change the place, the word or the scope.
- Silence does not prove that the feature is used.

Messages arrive through a new tool since December 2026, so the count of 2027 is made there.

## Recommendation

`go`. It is the most requested missing feature, the need is concrete and the behavior is known from other calendars.

## Approval

- Product: approved by advisor (Claude Opus 5.6 xhigh, task repeat-gate-product-r1, round 1), 2026-12-24, verdict
  `approve_with_edits`, all edits applied; mandate: stage `roadmap`; the text is the one of the amendment
- Product, amendment (numbers of people, check after the release, P02 and P04): approved by advisor (Claude Opus 5.6 xhigh, task repeat-gate-design-r1, round 1), 2026-12-24, verdict
  `approve_with_edits`, all edits applied; mandate: stage `roadmap`; evidence body sha256 `423a0f512b8c` (without this section)
- Product, amendment (merged as it is built, before 4.0.0): approved by advisor (Claude Opus 5.6 xhigh, task repeat-gate-order-r1, round 1), 2026-12-25, verdict
  `approve_with_edits`, all edits applied; mandate: "hey can we go further and auto until the end this project"; evidence body sha256 `1d94f140d78d` (without this section)
- Product, amendment (two choices named, the order of the cuts): approved by advisor (Claude Opus 5.6 xhigh, task repeat-gate-final-r1, round 1), 2026-12-25, verdict
  `approve_with_edits`, all edits applied; mandate: "hey can we go further and auto until the end this project"; evidence body sha256 `d3cd0ac476e9` (without this section)
- Product, amendment (what the Android references are, the last round on the details): approved by advisor (Claude Opus 5.6 xhigh, task repeat-gate-details-r1, round 1), 2026-12-25, verdict
  `approve_with_edits`, all edits applied; mandate: "hey can we go further and auto until the end this project"; evidence body sha256 `186bce083f2c` (without this section)
- Product, amendment (the details on Android after the fourth round): approved by advisor (Claude Opus 5.6 xhigh, task repeat-gate-details-r1, round 1), 2026-12-25, verdict
  `approve_with_edits`, all edits applied; mandate: "hey can we go further and auto until the end this project"; evidence body sha256 `57cd58b77617` (without this section)
- Product, amendment (the last date): approved by advisor (Claude Opus 5.6 xhigh, task repeat-gate-last-date, round 1), 2026-12-26, verdict
  option A, the text applied; mandate: "hey can we go further and auto until the end this project"; evidence body sha256 `f29f3ccf16bb` (without this section)
- Product, amendment (what the built apps score, three screens behind their reference): approved by advisor (Claude Opus 5.6 xhigh, task repeat-gate-last-date, round 11), 2026-12-27, verdict
  `approve` for the comparison, `revise` for what is left before the end, texts of the advisor applied; mandate: "hey can we go further and auto until the end this project"; evidence body sha256 `c69ca3cacfa4` (without this section)
- Product, amendment (the website first, the phones with version 4): approved by human (owner), 2026-12-28; T3 Code thread of the project: "go ahead if you want to add repeating events to everyone
  just know we'll launch v4 rollout in the stores in a few weeks so it will be only available on web"
