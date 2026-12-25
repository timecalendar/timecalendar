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
| T02 | Nothing. It is a new module |
| T11 | Nothing left |
| T12 | #872 |
| T01, first part | T02, #871, #873, #883, #884. From the thread of the engine and the server: its check of the joining, `JoiningSheet.notKept`, the last review of the sync and its repairs. That thread reads the text of our pull request first. #877 goes first when it is ready for review, not while it is a draft |
| T01, second part | Its first part, and #875 |
| T03 | T01 |
| T04, then T05 at once | The pull request of the phone that lets an undo give back unknown fields (`feat/mobile-undo-gives-back`), #875, #877, #878, #879, #884, and the tiles and details of T12 |
| T07, T08 | #883 and T11 |
| T10 | First pull request: T01 and #877. Second: T04 and T07 |
| T06, T09 | Last, after T10 |

**#864, #869, #874** (a link that gives no calendar) wait for the word of the owner. Their author agrees that our work goes first, and brings them up to date after it.
When the word comes before we are ready, they go first.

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
- [ ] If the details on Android are still behind Google Calendar on the built app, the owner has decided before the value of the phone opens.
- [ ] The owner opens the value of the website, once a phone version with T05 and T10 is available to everyone in both stores.
- [ ] After the first of the two, the simulator of the sync has passed 14 nights in a row with series.
- [ ] At the end of the first October after the release, read the messages of September and October
  ([product.md](product.md#risks-and-kill-criteria)).
