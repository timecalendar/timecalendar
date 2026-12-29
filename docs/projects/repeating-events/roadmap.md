---
kind: roadmap
status: approved
---

# Roadmap

One epic, 12 tickets.

## Sequencing principles

1. **What the parts share comes first:** the fields of the account (T01), the dates (T02) and the function that changes a series (T03).
2. **Then the phone and the website advance side by side,** each in three steps: show a series, change it, and last offer "Répéter".
   Until its last step, an app shows no trace of the feature.
3. **Everything is merged as it is built, hidden,** and Cloud sync and 4.0.0 go first ([D04](decisions/D04-merged-hidden.md)).

## Epic order and dependencies

1. E01: Repeating personal events ([README](epics/E01-repeating-events/README.md))

| Ticket | Depends on | Size |
| --- | --- | --- |
| [T01](epics/E01-repeating-events/T01-contract.md) The account accepts a series | T02, Cloud sync | M |
| [T10](epics/E01-repeating-events/T10-joining-and-bringing-back.md) Joining and bringing back keep a series whole | T01, T04, T07 | M |
| [T02](epics/E01-repeating-events/T02-dates.md) The dates of a rule, the same everywhere | | M |
| [T03](epics/E01-repeating-events/T03-edit-plan.md) Changing a series without losing a date | T01, T02 | L |
| [T12](epics/E01-repeating-events/T12-phone-design-system.md) Tiles, details and red buttons of the phone read better | | L |
| [T04](epics/E01-repeating-events/T04-phone-shows.md) The phone shows every date of a series | T01, T02, T12 | L |
| [T05](epics/E01-repeating-events/T05-phone-changes.md) One date, the following ones or all, on the phone | T03, T04 | L |
| [T06](epics/E01-repeating-events/T06-phone-form.md) "Répéter" in the form of the phone | T05, T10 | L |
| [T11](epics/E01-repeating-events/T11-web-design-system.md) Buttons, menus and panels of the website read better | | L |
| [T07](epics/E01-repeating-events/T07-web-shows.md) The website shows every date of a series | T01, T02, T11 | L |
| [T08](epics/E01-repeating-events/T08-web-changes.md) One date, the following ones or all, on the website | T03, T07 | M |
| [T09](epics/E01-repeating-events/T09-web-form.md) "Répéter" in the form of the website | T08, T10 | L |

**Longest chain:** T02, T01, T03, T04, T05, T10, T06. T04 is merged only when T05 is ready.

## What may be merged when

A ticket is written as soon as its own dependencies are ready, and merged when the work of [Cloud sync](../cloud-sync/roadmap.md) in the same files is
on `main`. Its tickets are named here in words, with their numbers there.

| Ticket | Merged after |
| --- | --- |
| T12 | Nothing left |
| T03, second part | The repair of a deleted event whose task moved, and the simulator work of Cloud sync (#934, #955) |
| T04, then T05 at once | T03; the scripts of series played on the real server (#934) |
| T07, T08 | Nothing left |
| T10 | First pull request: nothing left. Second: T04 and T07 |
| T06, T09 | Last, after T10 |

**A merge stops** when one of these is true: the simulator loses or misplaces a record, or no longer finds a planted bug; a field or a merge rule that exists
would have to change; a repair that loses data is open in the same files; an event without a rule reads differently after the update; the phone is slower than
`main` in the same run; a ticket of Cloud sync would have to wait for ours; the quiet period of D04 has begun.

**If time runs out,** the scope is cut in the order of [product.md](product.md#appetite-and-constraints).

## Parallel work

Three agents at most: one on what is shared, then one on the phone and one on the website.

| Shared place | Who changes it |
| --- | --- |
| `client-core/src/sync/contract/`, the server and the generated clients | T01, then T10, in pull requests announced to the other projects |
| `client-core/src/events/` | T02 the dates, T03 the changes, each in its own file |
| Phone database schema | T04 only |
| The simulator, `client-core/test/sync/simulator/` | T01, then T03 and T10, one at a time |
| The design system of the website | T11, then T07 and T09 for their own parts |
| Words of a rule | T02 the structure, T04 and T07 the translations of their app |

## After delivery

- [ ] The two switches exist in each environment of the server, both off, and the lowest version of the phone is written before its switch opens.
- [ ] The owner opens the value of the phone in the switch, with its lowest version, when the QA of the epic is green and the server and website of that commit are in
  production. The review notes of that version name "Répéter".
- [x] Before the value of either app opens, an event that is deleted offers back each task that another device had moved to it since. It is a rule of the
  server, done by Cloud sync (#975): a change of a series moves tasks by itself, so this becomes ordinary.
- [x] Before the value of either app opens, a task moved to an event already deleted is offered back too, and the server in production has this rule (#979, in production since 2026-12-26).
- [x] Before the value of either app opens, a mark of a hidden date whose series exists neither on the device nor in the account no longer enters the account when a device joins it (#1021).
- [ ] Before the value of the phone opens, every part of the same day leaves the family when one of them is edited ([D03](decisions/D03-this-following-all.md)), in the build of the phone too
  (on `main`, #1013).
- [ ] Before the value of the phone opens, the day of a changed date that is deleted beside the one kept by "Jamais" stays in the series, in the build of the phone too
  (on `main`, #1021).
- [ ] Before the value of the phone opens, what the student did not touch in the form is read again when it is saved ([D03](decisions/D03-this-following-all.md)), in the build of the phone too
  (on `main`, #1037).
- [ ] Before the value of the phone opens, a day that the student typed is the one that is saved when another device
  moved the event meanwhile, also when the calendar shows another time zone than the one of the series, in the build of the phone too (on `main`, #1055).
- [ ] Before the value of the phone opens, a date changed alone and a part made by a cut keep a place, a note and an exam mark that nobody ever set as never set, in the build of
  the phone too: an empty one would win over a note typed elsewhere after the server goes back to a backup (on `main`, #1050).
- [ ] Before the value of the phone opens, the lines of the form on iPhone stay in their place when the form scrolls with the keyboard open, and the symbol of the repetition cuts no title of the week, in the
  build of the phone too (on `main`, #1061 and #1065).
- [x] Before the value of the phone opens, the − / + control of the form on iPhone stays in its row while the form scrolls with the keyboard open, at the normal and at the largest text (on `main`, #1082).
- [ ] Before the value of the phone opens, the first tap in a form that has just opened has been tried on a real iPhone, on the title and on "Répéter". On the test machine it sometimes does nothing.
  Also there: a scroll at an ordinary speed that starts on "Fin de la répétition" changes nothing. A finger that almost does not move opens the menu, and the choice under it is taken when it lifts.
- [x] Before the value of the website opens, opening a personal event asks the account for news, on both apps (on `main`, #1035).
- [ ] Before the value of the phone opens, the owner has seen the [scores of the built apps](epics/E01-repeating-events/README.md#comparison-on-the-built-apps) and has decided: the details on Android, and the
  form and the end on iPhone, are behind their reference.
- [ ] Before the value of the phone opens, on a real iPhone and a real Android phone: a weekly event is created, the number of times is changed, one date is changed and one is deleted with VoiceOver and with TalkBack, and the event shows in the
  widget and in a reminder.
- [x] The value of the website is open in production, by decision of the owner of 2026-12-28, while accounts are closed there ([D04](decisions/D04-merged-hidden.md)).
- [ ] Before accounts open in production, the server and the website there have #1091 and #1093, and a phone version with T05 and T10 is in both stores.
- [x] After the opening of the website, the release run of the simulator of [Cloud sync](../cloud-sync/roadmap.md#after-delivery) has passed on a commit with series (2026-12-29, on `53f3bdbf1`). A later change of the sync asks
  for a new run, as written there.
- [ ] At the end of the first October after the release, read the messages of September and October
  ([product.md](product.md#risks-and-kill-criteria)).
