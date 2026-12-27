---
kind: decision
id: D03
status: approved
traces-to: [P02]
---

# D03: This event, this one and the following, or all

## Context and evidence

Google Calendar offers "this event", "this and following events" and "all events". Apple Calendar offers "this event only" and "all future events". The
messages describe three moments: one practice is cancelled, the hour changes from January, the place was wrong from the start.

## Choice

**The question comes when the student saves or deletes,** never before, with three answers, in this order:

1. Cet événement
2. Cet événement et les suivants
3. Tous les événements

The first row that fits decides:

| Situation | Answers offered |
| --- | --- |
| Only tasks or the exam mark changed | No question: they always belong to the date on screen |
| The repetition was set to "Jamais" | One confirmation: "Supprimer les dates suivantes ?". The open date and the earlier ones stay. No question when no date follows |
| The rule or its end changed | "Cet événement et les suivants" and "Tous les événements". When a new repetition, counted from the first date, does not give the same dates as the first answer from the day on the form on, only that first one, with one confirmation: "Modifier cet événement et les suivants ?". On the first date that shows, one confirmation: "Modifier tous les événements ?". None when it is the only date that shows |
| The day changed, and the others cannot follow: the rule has several days a week; or it counts in months or years and the new day is in another month; or the moved rule does not give the new day, as 30 May moved to 31 May in a series that starts on 30 April | "Cet événement" only. The form says it under the date, before saving ([R1](../screens.md#r1-the-form)) |
| The hour or the day changed, on a date that already had its own | "Cet événement" only, said in the same way |
| The open date is the only one that shows | No question. It is saved, or deleted after the usual confirmation, as with "Tous les événements" |
| The open date is the first or the last one that shows | "Cet événement" and "Tous les événements" |
| Any other date, changed or not | The three |

**A date is before or after another one by its name** ([D02](D02-a-changed-date-is-an-event.md)), not by the day it was moved to.
The last date of a part that another part follows is a last date too.

**What the student changed** is the difference between the form as it opened and as it was saved: some fields, an hour or a length, a number of days, all counted on the clock of the rule.
Only that difference goes to the series. On a date renamed "Match", a new room for the following ones changes the room of the others, not their title.

**What the student did not touch is read again when it is saved.** The open date has a day, a start and a length. Each one is what the student typed, or else what the date has at that moment. So a new
title never brings back an hour that was changed elsewhere while the form was open. While the open date can still be followed ([Design](../design.md)), the form shows it too: a field that the student did not touch follows the event, also for an event that shows once,
and a field that the student typed stays as typed. When another device moves the series to another day, cuts it before that date, or makes that date an event of its own, for example with another hour for
that date only, the form says that the event has changed and saves nothing. The student opens it again. When a repetition starts or changes, the day stays the one of the form, because the words of the form name it.
A changed date keeps its own day.

**What each answer does**

- **This event:** [D02](D02-a-changed-date-is-an-event.md). Deleting hides the day, and removes the changed event with its tasks if there is one.
- **The following ones, change:** a new series starts on the day that the rule gives for the open date, moved by the days just typed. It has the values of the series and what the student changed, the same end and `partOf` with the name of that date, or of an earlier day when the repetition changes (below). The first series is not touched: it
  shows until the day before, by the rule of reading.
- **The following ones, delete:** the series ends the day before. The changed dates it had from then on are deleted, with their tasks,
  and their marks are set back to visible.
- **All, change:** only the fields that the student changed are written on the series. Past dates change too.
- **All, delete:** the series before it in the family, if there is one, ends the day before it, unless it has no date to show. Then the series and its changed dates are deleted, with their tasks.
- **"Jamais":** the open date stays once, with its tasks. The series ends the day before it, and the open date becomes an event of its own if it is not one yet. On the first date that
  shows, the series itself loses its rule and takes the day and the hours of that date. The part before it, if there is one, ends as for "all, delete", and the days hidden by its
  marks are set back to visible. If that date already was an event of its own, that event stays, takes the tasks of the series, and the series is deleted. The following dates that were
  changed stay, and so do later parts.

After a cut, each part is a series of its own: "all" and "the following ones" mean the dates of the part that is open. A changed date belongs to the part that covers its name, unless two parts give it (below).

**An event of its own that starts to repeat begins a new family:** its `partOf` is cleared in the same edit. This holds for a changed date that no longer belongs to a series and for a date kept by
"Jamais". Otherwise it would hide the old series from that day on, or end where the next part starts. The event keeps its id and its tasks. `partOf` is cleared before `repeat` is
written, and an undo does the opposite, so the other devices never show the first series cut short in between. When the device joins an account that still holds the changed date, both fields of
the account stay: the date is as it was there, the new rule is not kept, and the student is told.

The first series of a family has no `partOf` to clear. When "Jamais" stopped it and later parts or changed dates still name it, its `partOf` names a new family, with a new id. Otherwise the
next part would end the new repetition.

**When two devices cut the same series** on 15 and on 22 October, the first part shows until the 14th, the second until the 21st, and the third goes on.

**A part can have no date left to show,** when the next part starts before its first day. It stays stored as it is, and an answer about another part never changes or deletes it. When the part that
covers it goes, by a deletion or by "Jamais", its own dates show with what was typed on them. The student deletes them if they are not wanted. The series before it still ends where it starts.

**When both cut it on the same day,** two parts show the same days until the student deletes one. The next change or deletion in one of them first makes each of these parts a series of its own: its
`partOf` is cleared. The first series has none to clear: when it is one of them, it keeps the family and the others leave. Each part keeps its removed dates and its last day, and the series before them
ends on the day before. This step alone changes nothing on screen, and an undo does not put the parts together again. When the series before them cannot hold that end, because it has no date to show or
because the end is after 2199, only the part that is edited leaves.

**All of them leave, because another device can still send a change made before.** That change names the family and the day, never the part. A part that stayed would take it: it would lose a date, and
"all" on the late date would delete the wrong series. Now the late date is an ordinary event beside the one of its series, and the student deletes one.

**A changed date that both parts give belongs to neither.** Nothing stored says which part it came from, and its title can have been typed on that date alone. It is an ordinary event: it is changed and
deleted without a question, "Répéter" says "Jamais" on it, and an edit of it does not separate the parts. A change or a deletion of all the dates of one part leaves it as it is. When the parts separate,
its `partOf` is cleared in the same edit and its name stays hidden in both. Once it is deleted, neither part shows that date again.

**Changed dates follow, field by field.** When the following ones or all are changed, a changed date takes the new value of each field
that still had the value of the series. It is written as a repair, so what the student typed for that date stays, also when it was typed on another device that had not synced. The
start and the end are one field. The date that is open takes everything the student just typed.

**When the day moves** for all or the following ones, from Thursday to Friday, `from`, `shift` and `until` move by that number of days. No name changes: a hidden date stays hidden on its new
day, and moving the series back gives the same dates. A changed date that has come to have the day and the hour of the series follows it again, because nothing stored tells the two apart. An undo does give back what was there. In weeks, no date is gained or lost. In months, the 29th, the 30th and the 31st show nothing in a month that does not have them, and the form says so ([R1](../screens.md#r1-the-form)). An end typed in the same
save is kept as typed. Days picked in "Répéter" change the rule and not `shift`.

**When the repetition changes** (how often, or on which days), the day on the form is one of its dates. "The following ones" start on it.
When that day is before the open date, and no other date shows or was changed from that day until the open one, the new series takes the name of that day: Thursday the 15th moved to Monday the 12th with "lun. et jeu."
gives 12, 15, 19, and the open date needs no event of its own. The same holds for the first date of a later part, whose `partOf` then names that day. When another date is in between, it stays, the day typed is for the open date
only, and the others go on after its old day. Another part of the series that starts from that day until the open date counts as such a date, also when it shows no date. "All" counts from the first date, and is offered only when the new repetition then gives the same dates as "the following ones" from the day on the form on. On the first date that shows, the whole series starts on that day, also when an earlier date was removed. For a date that already had its own day or hour, the day that counts is the one the series gives for it. When the open date
already was an event of its own, with the day and the hour of the series, it becomes the date of the new repetition on that day: it takes its name, and its old name is free again. So the calendar has the same days with or
without notes on that date. When the days of the week leave out the day just typed, that day stays on the open date only.

**A new end alone moves no date.** A day typed in the same save, which the others cannot follow, stays on the open date.

**After a change is saved, the day and the hour on the form always show.** When the series does not show them, whatever the reason, the open date stays there as an event of its own.

**A repetition that leaves no date to show is refused,** and the form says so. Only "delete" makes an event disappear.

**A change of the rule never deletes a changed date,** even on a day the new rule does not give or after a new end, because the student typed it. It stays
as an event of its own, with its tasks. Only "delete" deletes it. The question says it when there are some: "Les dates que vous avez modifiées ou qui ont des tâches resteront."

**Undo** gives back every record that the action touched, as one step, on the website as for a simple event. The phone
asks before it deletes, as today.

## Options considered

| Option | Why not |
| --- | --- |
| Two answers, as Apple | "All" is the case of the wrong place typed in September. From the first date, Apple's "future events" does it, but the student has to find that date |
| "All" with a repetition that does not give the same dates from the day on the form on | The date that the student has open disappears, or the practice falls on the 8th when the form said the 15th |
| "This one and the following ones" on the last date | It says the same as "this event". It would start a series of one date, and what is typed there shows nowhere when another device changes or deletes that date, or only adds a task to it, before the two sync |
| The only date that shows becomes an event of its own | It keeps a copy of the whole series: a title that another device types for all the dates then shows nowhere. And when the series is made longer later, its new dates have the old title |
| Ask when the form opens | The student does not know yet what they will change, and a question before each correction is a step for nothing |
| "All" erases the changed dates | Google does it when the hour changes. The student loses the note of one practice without being told |
| "All" leaves past dates alone | It is the second answer, from today's date |
| Move the marks and the changed dates to the new series when it is cut | Two devices, or a message that stops halfway, would leave them divided |
| End the first series when it is cut | A second record to write. If the new series is refused or late, the following dates disappear |
| Keep one record, with a list of periods | One field for every value of every period: a title typed on the phone would replace an hour typed on the laptop |

## Tradeoffs and consequences

- Cutting a series gives two entries in the list of personal events. It is also what Google and Apple do.
- A change on the last date is for that date only. When the series is made longer afterwards, the new dates have the values of the series.
- The end shown is the stored one. For a part that another one follows, it is the last date it shows.
- After a move of one day, "jusqu'au 18 décembre" reads "jusqu'au 19 décembre".
- The rules above are one pure function with a table of examples, shared by the phone and the website. It is the largest piece of the project.

## Approval

- D03: approved by advisor (Claude Opus 5.6 xhigh, task repeat-gate-design-r1, round 1), 2026-12-24, verdict
  `approve_with_edits`, all edits applied; mandate: stage `roadmap`; evidence body sha256 `ef188242616b` (without this section)
- D03, amendment (the only date that shows): approved by advisor (Claude Opus 5.6 xhigh, task repeat-gate-final-r1, round 1), 2026-12-25, verdict
  `approve_with_edits`, all edits applied; mandate: "hey can we go further and auto until the end this project"; evidence body sha256 `c02a381a167c` (without this section)
- D03, amendment (a changed date that starts to repeat): approved by advisor (Claude Opus 5.6 xhigh, task repeat-gate-join-repeat, round 1), 2026-12-25, verdict
  `approve_with_edits`, all edits applied; mandate: "hey can we go further and auto until the end this project"; evidence body sha256 `7ff2a1c856b5` (without this section)
- D03, amendment (the day on the form always shows): approved by advisor (Claude Opus 5.6 xhigh, task repeat-gate-t03-readings, round 1), 2026-12-25, verdict
  `approve_with_edits`, all edits applied; mandate: "hey can we go further and auto until the end this project"; evidence body sha256 `af83b9d77569` (without this section)
- D03, amendment (a changed date moved onto a date of the new repetition): approved by advisor (Claude Opus 5.6 xhigh, task repeat-gate-t03-six, round 3), 2026-12-25, verdict
  `approve_with_edits`, all edits applied; mandate: "hey can we go further and auto until the end this project"; evidence body sha256 `e89da1e33ea2` (without this section)
- D03, amendment (two parts of the same day): approved by advisor (Claude Opus 5.6 xhigh, tasks repeat-gate-t03-twins and repeat-gate-t03-first-leaves, round 4), 2026-12-25, verdict
  option D, all texts applied; mandate: "hey can we go further and auto until the end this project"; evidence body sha256 `68b462f51f40` (without this section)
- D03, amendment (a part that shows no date): approved by advisor (Claude Opus 5.6 xhigh, task repeat-gate-t03-empty-part, round 6), 2026-12-25, verdict
  another option than those asked, the texts applied; mandate: "hey can we go further and auto until the end this project"; evidence body sha256 `e03ffd72a8b5` (without this section)
- D03, amendment (an earlier day with a new repetition): approved by advisor (Claude Opus 5.6 xhigh, task repeat-gate-earlier-day, round 1), 2026-12-26, verdict
  option D, all texts applied; mandate: "hey can we go further and auto until the end this project"; evidence body sha256 `54933076cf73` (without this section)
- D03, amendment (the last date): approved by advisor (Claude Opus 5.6 xhigh, task repeat-gate-last-date, round 1), 2026-12-26, verdict
  option A, all texts applied; mandate: "hey can we go further and auto until the end this project"; evidence body sha256 `607339e17e5d` (without this section)
- D03, amendment (another part between the two days): approved by advisor (Claude Opus 5.6 xhigh, task repeat-gate-part-between, round 3), 2026-12-26, verdict
  approved with the text of the advisor, applied; mandate: "hey can we go further and auto until the end this project"; evidence body sha256 `728ade462bf6` (without this section)
- D03, amendment (a changed date that two parts give): approved by advisor (Claude Opus 5.6 xhigh, task repeat-gate-two-owners, round 1), 2026-12-26, verdict
  `approve_with_edits`, texts of the advisor applied; mandate: "hey can we go further and auto until the end this project"; evidence body sha256 `9af55db99b36` (without this section)
- D03, amendment (what the student did not touch): approved by advisor (Claude Opus 5.6 xhigh, task repeat-gate-untouched-hour, round 1), 2026-12-26, verdict
  `approve_with_edits`, text of the advisor applied; mandate: "hey can we go further and auto until the end this project"; evidence body sha256 `dd63aa770855` (without this section)
- D03, amendment (every part of the same day leaves): approved by advisor (Claude Opus 5.6 xhigh, task repeat-gate-late-date, round 1), 2026-12-26, verdict
  `revise`, texts of the advisor applied; mandate: "hey can we go further and auto until the end this project"; evidence body sha256 `6c29b067eae0` (without this section)
- D03, amendment (an open form follows its event): approved by advisor (Claude Opus 5.6 xhigh, task repeat-gate-last-date, round 11), 2026-12-27, verdict
  `revise`, texts of the advisor applied; mandate: "hey can we go further and auto until the end this project"; evidence body sha256 `8607bf68f510` (without this section)
