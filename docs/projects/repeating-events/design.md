---
kind: design
status: approved
---

# Target technical design

## Current context and constraints

- A personal event is one record with `title`, `color`, `time`, `location`, `description` and `exam`. The phone keeps it in the
  SQLite table `personal_events`, the website in its own store, and the account as one item of the kind `personalEvent`
  ([Cloud sync](../cloud-sync/design.md)).
- The account merges field by field, the last one typed wins, and a deletion wins over a change
  ([D02 of Cloud sync](../cloud-sync/decisions/D02-conflict-rules.md)).
- A device keeps a field it does not know and never sends it back changed. After an update that knows it, the device downloads
  the account again, once. The server refuses a field it does not know, so it learns first.
- Installed versions stay for years. 4.0.0 contains this feature if it is ready before the team test ([D04](decisions/D04-merged-hidden.md)).
- The phone lets the student choose the time zone of the display. Dates are typed and shown in that zone.
- Many screens read personal events: the calendar and the agenda, Home, the widget, the class reminders, the search, the
  tasks and the list of personal events on the phone. The grid, the agenda, the search, the tasks and the printed page on the website.

## Target architecture

```mermaid
flowchart LR
  A[(Series, changed dates<br/>and hidden days)] --> B[datesBetween, nextDate<br/>client-core]
  B --> C[Calendar, Home, agenda, widget,<br/>reminders, search, lists, print]
  D[Form and question:<br/>this event, following, all] --> E[planSeriesEdit<br/>client-core]
  E --> F[One local write, one undo] --> A
  A <--> G[Account sync]
```

- **A series is one event with a rule** ([D01](decisions/D01-one-event-with-a-rule.md)). Its dates are computed when they are shown and
  are never stored.
- **A date that differs is an event of its own,** and a removed date is a mark that hides a day
  ([D02](decisions/D02-a-changed-date-is-an-event.md)). Two devices that change or remove different dates never touch the same record.
- **"This and the following" starts a second series that names the first one** ([D03](decisions/D03-this-following-all.md)). Each date belongs to
  one series only, by a rule of reading, whatever two devices did.
- **A date has a name:** the first series and a day. Moving, cutting, deleting or bringing back a series rewrites no mark and no link. One change of the rule does: a changed date that is moved onto a date of the new rule takes its name ([D03](decisions/D03-this-following-all.md)).
- **The name of a date never says on which event an open screen acts.** Another device can give the same name to another event. Details, a pick, a question or a form keep what they last showed:
  the id of the event, whether it happened once, and its time. One search in `client-core` answers for what is shown and for what is written:
  - An event that happened once is found by its id, while it happens once. One that starts to repeat is found on the day that was on screen.
  - A date of a series is found by the id of its series, on the same day of the student: a new hour is followed. A cut before that date made elsewhere, or anything
    that makes that date an event of its own there, such as a first task, closes the screen. The student opens it again.
  - The edit of the student, and its undo, say themselves which date the screen shows next.
  - A date that is missing may come back during half a second, as the same id at the same time. After that only the student opens it again.
  - What is written without a question goes only to the day that was on screen: a new task, a text left in a field, a deletion.
- **`client-core/src/events/` holds the functions that matter,** and both apps call them:
  - `datesBetween({ events, marks }, range, clock)` gives `{ event, day, startsAt, endsAt }` for each date that touches a range, where `event` is the record to read and `day` the name of the date.
    `nextDate({ events, marks }, now, clock)` gives, for each event, its next date, or its last one. The reader can say which changed dates do not count for a series, because they have a line
    of their own. An event outside any series has no `day`. They are
    arithmetic on days, so a range ten years after the start costs the same as the first week.
  - `planSeriesEdit(input)` receives the series, its changed dates and marks, their tasks, the open date, the edit and the choice of
    the student. It returns the ordered list of records to create, change and delete. It reads no storage and no clock.
- **One time zone conversion, in `client-core`,** made with `Intl.DateTimeFormat`, which the phone already uses for the hours of a zone. The three systems then agree on the two nights when the
  clocks change. The functions receive it as an argument, for the tests.

## Data and contracts

Two optional fields are added to `personalEvent`, and one kind of record, in the account, on the phone and on the website. No field that
exists changes: an old app would drop a new part inside it.

```ts
type PersonalEventFields = {
  // title, color, time, location, description, exam: unchanged
  repeat: Repeat | null
  /** With a rule: this series replaces the family from that date on. Without: this event replaces that date. */
  partOf: DateOf | null
}

/** A new kind, never deleted, like the marks on classes. */
type DateMarkFields = {
  date: DateOf // written once
  hidden: boolean // the series does not show on that day
}

/**
 * The name of a date. `event` is always the first series, also after it was cut in two or deleted.
 * `day` is the day the rule gives, less `shift`: the day this date had before the series was moved.
 */
type DateOf = { event: string; day: Day }

type Repeat = {
  from: Day // the day of the first date
  shift: number // how many days the student moved the series. 0 at first
  every: number // 1 to 99
  unit: "day" | "week" | "month" | "year"
  weekdays: Weekday[] | null // 1 is Monday, sorted. Only for "week", only with two days or more
  until: Day | null // the last day it may happen on, included. 2199 at most
  zone: string // "Europe/Paris"
}

type Day = string // "2026-10-15", in the zone of the rule
```

- **The days come from `repeat.from`, the hours from `time`.** `time` also holds the first date, which is what an app that does not know `repeat`
  shows. When such an app moves the event to another day, the hour of every date follows and the days do not.
- **Moving a series keeps the names.** Thursdays moved to Fridays: `from` and `shift` both gain one day, so Friday the 23rd is still named the 22nd. The mark that
  hid Thursday the 22nd hides Friday the 23rd, even when it was made on another device at the same time.
  A move that would change a name is offered for one date only ([D03](decisions/D03-this-following-all.md)).
- **A family** is the first series and everything that names it. The first series starts the family on its first day, any other one on the day of its `partOf`.
  A series shows the names from its own day until the one before the next series of the family starts. Two that start on the same day both show, so no text is hidden.
- **A changed date belongs to a series while the rule of that series gives its name.** After a new rule, an earlier end or a deletion of the series, or when two parts that start on the
  same day both give it ([D03](decisions/D03-this-following-all.md)), it is an ordinary event: no question, no "Modifié pour cette date", and it follows nothing.
- **A hidden date joins an account only with its family:** when no event of that family is on the device or in the account, it goes away with the joining, without a question. "Annuler" on the deletion of
  the event is then refused, also in the short time after the return from the sign-in: the website says so and writes nothing.
- **An event that replaces a date hides it by itself,** with or without its mark. The mark is there for the day an old app deletes that event.
  A mark says nothing about an event without a rule. Both of its fields are required when it is created.
- `Repeat` is one field: two halves of a rule never mix. The rule itself has an equivalent in the calendar standard (RRULE), so an export is
  possible one day.
- **Ids.** `getDerivedId` gains two uses, frozen by examples: `("dateMark", event, day)` and `("changedDate", event, day)`. Two devices that hide or
  change the same date write one record. When a mark of that date exists already, the id of the changed date is random: the computed one may have been deleted, and a deleted id
  never comes back. Two live events that replace the same date both show.
- **A changed date is created in two steps in one write:** its copy of the series as a repair, which only fills what is missing, then what the student
  changed, as an ordinary change with its time. Two devices that change the place and the title of the same practice keep both.
- **These fields never change once an app says format 2:** not their parts, their words, whether they can be emptied, or whether a creation needs them. A rule that `Repeat` cannot say, like "the third
  Tuesday", would be a new field next to it, and `time` would still hold the first date.
- **Limits:** the account refuses a rule outside the values above as `invalid`. A device that reads a rule it cannot understand shows the first date, like an old app.
- **A value that only follows the series is written as a repair too,** with what the device had seen. A place typed for one date on the phone therefore wins over
  "all the events" changed on a laptop that had not seen it, whichever arrives first.
- **In the contract,** `repeat` joins `offeredBack` and `SYNC_FORMAT` becomes 2. An app says 2 from the version that has a place for every field and kind of format 2: T04 for the phone, T07 for
  the website. Until then it says 1 and keeps what it does not know. With its first version that says 2, each device downloads the account once.
- **Only if 4.0.0 leaves without series: a series deleted by an old app is always offered back.** The request says the format of the app that sent it. When a deletion with
  format 1 removes an event that has a rule, the server keeps its content and that of its tasks for 30 days, as it does for a text that the
  device had not seen. The update of the phone marks the deletions still waiting as having seen nothing, so one made just before the update is offered back too.
  Simple events deleted then are offered back too: the phone no longer knows which one had a rule.
  As for any deletion, the devices that had the series offer it.
- **A series that comes back joins its family again.** It has a new id, computed after a deletion elsewhere, random after an undo. It is written with `partOf`: the family and the day
  it had. Marks, changed dates and later series name the family, so nothing else is written.
  Where the id stays the same, as on a phone without an account, `partOf` is not added. The support command lists the deleted
  changed dates of the family with the days that the student saw, and the operator names the ones that come back with the series. It keeps the ids they had.
- **Joining an account:** the series that begins a family on one side compares with the ones that begin a family on the other, by the rules for events and the same `repeat`. It is the only
  series that starts on the first day of its family: the first series, or the one that came back in its place. `shift` is not compared: a series moved as a whole and one typed on the right
  days show the same dates. An event with a rule never meets an event without one. Then, inside two families that met, later series of the same day, and changed dates of the same name, by
  the same rules: two different notes stay two events. All that names the family of the device then names the one of the account, with its names of dates, and the marks are written again
  under them. The event that met takes `partOf` and `repeat` from the account.
  These stay two, because a student can delete a copy and cannot separate two events that were put together: a series whose family the other side already knows, a changed date whose series
  is gone beside an ordinary event, two series with other days, hours or rules.
  In the counts of the joining screen a series is one event, and so is each later part of a series that was cut. Marks are not counted. A changed date counts only when it is all there is to
  add.
- **Signed out with the data kept,** removing a date is a change, like hiding a class: it is sent when the student signs in again. Deleting a stored event, a changed date included, follows
  [Cloud sync](../cloud-sync/decisions/D04-joining-and-leaving.md): it comes back with its tasks.
- **Marks count in the 10,000 records of an account,** like the marks on classes. A student who removes 40 dates a year uses 40. Nothing cleans them.
- **After a restore of the server,** an old app sends back a series without its rule, because it sends only the fields it knows. An updated device
  finds the rule missing in the account and adds it, as for any field that was never set.
- **Phone database:** two nullable text columns on `personal_events`, an index on the rows that have a rule, one on the event of `partOf`, and a table
  `date_marks`. At the first start of the version that has them, right after the migration and before a screen or the sync reads anything, what the phone kept as unknown moves to the new
  columns and to `date_marks`. This is the general repair of Cloud sync. It looks at what the version knows, not at the format. A value that a column refuses stays in the unknown copy. The
  columns of `repeat` and `partOf` accept any object: the reading decides whether the rule is understood. The full download of format 2 then checks the whole.
- **Website database:** `repeat` and `partOf` travel in the rows of the events and need no new version. The marks get a table in the database of the browser and one in the database of the
  account. Both versions go up in one deploy, once. The upgrade of the account database moves the `dateMark` rows from `otherKinds` to their table. A tab with older code becomes read-only until
  it is loaded again.

**Three reads.** The dates of a range, the next date of each series as the two lists below count it, and the stored events. The website computes one list for everything today: it is split
in the same three. A series is read whatever its first day, and its marks are read by event and day, never by the hour they are shown at.

**Names on screen.** A date is an event id and a day, two values. Routes, notifications and the widget carry both. A list builds a key from them and never reads it back.

**Readers and writers**

| Place | What it does with a series |
| --- | --- |
| Calendar, agenda, Home, widget, grid of the website, small month, printed page | Each date in the range on screen |
| Website: hiding an empty weekend, jumping to the next week that has an event | The dates of that week, and the next date from there |
| Class reminders | Each date of the next 10 days, within the 48 reminders of today |
| Search, list of exams | The series once, at its next date, or its last one when it ended. A changed date counts as a date of the series, at its own day and hour. It also has a line of its own in the search when its title, place or notes differ, and in the list of exams when its exam mark differs; it then no longer counts for the series there. Nothing when no date is left to the series |
| List of personal events | The series once, with its rule. "À venir" while a date is left, a changed one included. A changed date also has a line of its own when its title, place or notes differ. Not shown when no date is left to the series |
| Next class on the website, "Aujourd'hui" | The date of the day |
| Account screens: counts, differences, texts offered back, items not sent | One event. A rule is shown in words |
| Support tools | One event, with its rule, its changed dates and its marks |
| Tasks: details, quick add, attaching to another event, hub, progress | The event that owns the task. Writing one on a date first makes it an event of its own |
| Exam mark on a date, on the phone | The same. A mark that the event had before it repeated stays on the series |

## Security and integrity

- No new personal data: days and a rule, next to the times that are already stored. The published list, "événements personnels",
  stays exact.
- The server checks every part of the new fields. It never computes a date.
- **On the device,** an edit is one transaction with the queue of the sync, so it is never half applied.
- **Between devices,** the changes of one edit can arrive in several messages. `planSeriesEdit` orders them: what is created, then what changes, then what is deleted.
  - A cut is one new record. Without it, the other devices show the series as before.
  - A part that leaves another one of the same day writes its hidden days first, then the end of the series before, then its changed dates, then itself. Every step shows the same calendar.
  - A changed date is the new event, then the mark. The event is enough.
  - A deleted later series first ends the one before it, so its dates never come back in between.
  - "All" with changed dates can show the old hour on one of them until the next message.
- An account that is full, at 10,000 records, refuses what is created. The device keeps it and says so, as for any item. The other devices can miss one changed date, or the date kept by "Jamais", until the student makes room:
  nothing holds back the changes that come with it.

## Failure handling and observability

- **Unknown rule or unknown zone:** the first date shows, the details say "Répétition non prise en charge par cette version", and the
  event cannot be edited there, so the rule is not replaced by accident.
- **A day that does not exist,** the 31st or 29 February, has no event that month or year, as in the calendar standard, Google and Apple.
- **An hour that the clocks skip** is moved forward by the length of the jump. One that comes twice is the first one. The end is found in the same
  way. If it would come at the start or before it, the event keeps its usual length.
- The counter of refused changes of the sync exists, by kind and reason. A refusal on `dateMark`, or a new `invalid` on `personalEvent`, is a bug of ours.

## Rollout and rollback

1. Each ticket is merged when it is ready, hidden, outside the quiet period of D04 ([D04](decisions/D04-merged-hidden.md)).
2. The server that knows the new fields and the new kind goes to production. It changes nothing for the apps in use.
3. The phone app follows, in a store version of its own, because T04 adds a migration and raises the format. It shows and changes series from T05 on. The line "Répéter" is the last thing merged.
4. The website shows and changes series as soon as it is deployed.
5. One switch of the server, next to the one of the accounts, shows the line "Répéter": one value for the phone, with its lowest version, and one for the
   website. `GET /v1/client-configuration` gains `repeat: { offered, minimumVersion }`. The values are two flags, `repeat-phone` and `repeat-web`, and the version is the row `repeat` of `client_version_limit`. When it is missing or strange, "Répéter" is not offered and the rest
   of the answer is read as before. Both values are off without a setting, and on in the local environment.

**Rollback:** before the switch opens in production, the contract can be taken back. After, only forward: the switch hides "Répéter" on both, and series
already made keep showing and can still be changed.

No app goes back below T04 or T07. On the phone, another shape of the data has another runtime version, so neither an update nor a rollback runs older
code on newer data. An older website would leave the browsers already updated read-only. A fault there is repaired by a new version.

## Verification strategy

- **One table of examples,** `client-core/examples/repeats.json`: rules and ranges with the expected dates, and edits with the
  expected records. `client-core`, the phone and the website read it. It has the hours of 29 March and 25 October 2026,
  a night, and a device in another zone than the rule.
- **An independent check of the plain rules:** 2,000 rules made from a fixed seed are compared with the `rrule` package, installed for the tests only.
- **The simulator of the sync** creates, changes, cuts and deletes series on several devices, one of them with the old format, with requests of one change,
  lost answers and a restore of the server. Its judge knows the expected dates: none shows twice, no changed date disappears unless the student deleted
  it, and no removed date returns, except in the cases below.
- **Speed:** `client-core` has a command that measures. 60 series of ten years over six weeks stay under 5 ms on the machine of the CI, read before each release. No
  test fails on a duration.
- **Screens:** the tests of each app, one Maestro journey per phone system, one Playwright journey, and the [images](screens.md#images)
  of the mockups.

## Decision index

- D01: One event with a rule (`decisions/D01-one-event-with-a-rule.md`)
- D02: A date that differs is an event of its own (`decisions/D02-a-changed-date-is-an-event.md`)
- D03: This event, the following ones, all (`decisions/D03-this-following-all.md`)
- D04: Merged as it is built, hidden, and 4.0.0 never waits for it (`decisions/D04-merged-hidden.md`)
- D05: Each platform uses its own controls (`decisions/D05-native-controls.md`)

## Open risks

- Cloud sync is being finished while this is written. The first ticket checks the names and functions quoted here against `main`.
- **Two devices that change one series before they sync** can leave a date to correct by hand:
  - One deletes the following dates, the other cuts the series earlier: the second series stays until its own end. After "Jamais" on the first date, a date
    deleted before can show again in that second series.
  - Both cut it from the same date: both new series show, and the student deletes one. A date changed before the two parts met follows neither of them: the student changes or
    deletes it apart.
  - Both cut it, and one part covers all the days of the other: the covered part, its notes and its tasks show nowhere until the part that covers it goes. Its dates then appear, which can look
    like a deletion that did not work.
  - If a device that has not seen the other part changes one date meanwhile, or its part from a date on, both versions show: the date of the series, and what was typed. What was typed stays, and the
    student deletes one. If it deletes one date meanwhile, that date shows again, and the student deletes it once more. The other part loses nothing.
  - In two cases the other part can still lose a date, and "Tous les événements" on the late date can then mean that other part: when one part had to stay in the family
    ([D03](decisions/D03-this-following-all.md)), or when a third device deleted one part before it saw the other one.
  - Both start a part on the same day, then each changes the same date in its own part, while one has not seen the other part: one event stays, with all the tasks and the copied title, hour and
    place of the change that reached the account first. Of a field typed on both, such as the note, only the last one stays, and the other is not offered back. One part shows its ordinary date,
    and the other can miss that date.
  - One chooses "Jamais" on the first date, and the other changes that date for the first time or adds a task to it: the date shows twice, as the event that was kept and as the changed one,
    each with what was typed on it. The student deletes one. When the changed one is deleted, its day stays in the series: it shows again if
    "Jamais" is taken back, or if the event repeats again. Another date that had been moved to that day and was deleted there can then show again too, and the student deletes it once more.
    If the other device moved the date, both days show. If it removed the date, the date stays, once.
  - One deletes the whole series or the following dates, and takes that back: a date that was deleted alone before the two devices synced can show again, with its changes or without them. The student
    deletes it once more.
  - One deletes a date alone, and the other, which has not seen it, gives the series other days from that date on: the day that takes its place shows, and the student deletes it once more.
  - Both make the same event repeat, and one of them then changes its first date alone or adds a task to it: that date can show twice, as the changed one and as the first date of the other rule, on
    the same day or on another one. The student deletes one.
  - One chooses "Jamais" on a date that was an event of its own, then makes it repeat again, and the other, which has not seen it, gives the series other days from that same date: the event repeats
    only from the new day on. Its earlier dates are missing, and a short one can show no date at all. The student makes it again.
  - One takes back "starts to repeat" on a changed date, and the other, which has not seen it, changes the rule of that event afterwards: the event repeats and still names its date, so the
    first series stops the day before. The student deletes the second series and gives the first one its end back.
  - One changes a series, whole or from a date on, and the other, which has not seen it, takes away all the dates that would show the change: it deletes them one by one, makes each of them an event of
    its own by a change, an exam or a task, ends or cuts the series before them, or gives the whole series other days. What was typed shows nowhere and is not offered back. It is gone for good when the last date that shows is deleted,
    when the first one gets "Jamais", or when the same field is typed again. One edit is enough when a single date would show it: the only date left in a series, also one kept by "Jamais" that another device makes repeat again, a new end on
    the open day, or later dates that all have their own title. An event made to repeat again on other days keeps the last rule typed, which can be the one of the other device: it can then have no date
    at all. The same goes for what was typed on an event that showed once, also a changed date that had become an ordinary event, whichever
    device makes it repeat, when the other one takes away each date that would show it or makes it an event of its own, for example with a task on each. With three devices, or with two when the one that
    typed the task then cuts the series after that date and the other one deletes that date, a task can stay on a series without a date: the page "Tâches" still lists it, under the title of its event.
  - One makes an ordinary event repeat, then deletes its first date or moves it after the next one, and the other, which has seen neither, adds a task to that event or types on it: the task shows on
    the first date that is left, and a title, a place or notes on the dates of the series. Nothing is lost as long as the series still gives one of its dates. The same for a date kept by "Jamais" that starts to repeat again,
    whichever device makes it repeat, also for what was typed in the same save as "Jamais", and when the other device deleted that date with the following ones.
  - In the other cases, each title, place, note and task is still on a date or offered back, but a date is wrong or shows twice. The student sees it once both devices have synced.
    **A change made for all the dates is missing on some of them:** the other device had just cut the series, and the new part keeps the old title, place, notes, day or hour. The student opens a date of
    that part and makes the change again for all. **The day, the hour or the repetition is the one of the other device:** the last one typed stays, also an hour replaced by a new day, and the other one is
    not offered back. Dates deleted with the following ones can then show again, a date brought back by an undo can go again, and a date changed alone, such as an exam, can keep the day that the series
    lost. When one device makes an event repeat, or chooses "Jamais", while the other moves it, the day can come from one and the hour from the other. The student sets it again. **A part shows after its
    series was deleted:** the other device had just made it. A date changed alone shows there as an ordinary one, without its own hour or its exam mark. The student deletes that part. **A date deleted alone shows again in a new part:** a device deleted a
    date that was an event of its own and made a new part, and the other one, which has seen neither, then deletes the series or the following dates. The student deletes the date once more. **A date, a part or
    the whole series shows twice:** both devices took the same date out of the series, both brought back what they had deleted, or both changed one of two parts that start on the same day. The student
    looks at the notes and the tasks of both, and deletes one. **An event that repeated comes back once:** both devices brought it back after a deletion, and only one of them still had its rule. The first one to
    sync decides, and the other one offers its own again, with the rule. After the server comes back from a backup, a changed date can also miss a change made for all,
    and a title or a place typed on the series can go back to the one before when the device that still has the old one syncs first.
    One case loses what was typed: when that other device had cut or ended the series, or deleted the following dates, and no other date is left to show the change made for all. It then shows nowhere and
    is not offered back ([D02 of Cloud sync](../cloud-sync/decisions/D02-conflict-rules.md), loss 3).
  - None of this needs a lost network. An app or a page that stays on the screen asks for news only when it comes back to the front, after its own edit, or when the network returns: a website left open
    beside a phone can miss a change for hours. Asking for news when the student opens a personal event makes this rare. It is a pull request of its own ([T09](epics/E01-repeating-events/T09-web-form.md)),
    before "Répéter" opens on the website, and 4.0.0 does not wait for it.
- **A device that changes all the dates cannot update a changed date that another device has just made offline.** It keeps the earlier title, day, hour, place or
  notes, even when the student only added a task to it. When that date is the only one that stays, for example after a task and "Jamais" on it, what was typed for the series is lost and is not offered back.
- **One device deletes the series or the following dates while another, without a network, changes one of these dates or adds a task to it.** If the date was not an event of its own yet, it stays as a simple event.
  If it already was one, it is deleted with the others, like any event deleted on another device: its title, its day and hour, its place, its notes and its tasks are offered back
  ([D02 of Cloud sync](../cloud-sync/decisions/D02-conflict-rules.md)). A colour or an exam mark is not.
- **A student deletes a whole series that had a date deleted or changed alone, then signs in while "Annuler" is still on the screen, in practice from another tab:** its marks went away with the
  joining, so "Annuler" is refused with its message and the series stays deleted.
- **Only if 4.0.0 leaves without series, a student who brings back there the first series of a family** gets its rule under a new id, without the link to its family: its hidden dates show again,
  a changed date shows twice, and it no longer stops where a later series took over. A simple series is whole, and a later one keeps its link. An updated device can still offer the deleted series.

## Approval

- Design: approved by advisor (Claude Opus 5.6 xhigh, task repeat-gate-design-r1, round 1), 2026-12-24, verdict
  `approve_with_edits`, all edits applied; mandate: stage `roadmap`; evidence body sha256 `5e56b96e8cc6` (without this section)
- Design, amendment (the switch, the order of the merges, what is needed only for an old app): approved by advisor (Claude Opus 5.6 xhigh, task repeat-gate-order-r1, round 1), 2026-12-25, verdict
  `approve_with_edits`, all edits applied; mandate: "hey can we go further and auto until the end this project"; evidence body sha256 `2418999c2a6f` (without this section)
- Design, amendment (format 2 with the migration, the website database, the signature of `datesBetween`): approved by advisor (Claude Opus 5.6 xhigh, task repeat-gate-final-r1, round 1), 2026-12-25, verdict
  `approve_with_edits`, all edits applied; mandate: "hey can we go further and auto until the end this project"; evidence body sha256 `2182f591b5b7` (without this section)
- Design, amendment (a field never changes, what an undo on 4.0.0 gives back): approved by advisor (Claude Opus 5.6 xhigh, task cloud-sync-phone-1-advisor-learned-fields-r1, round 1), 2026-12-25, verdict
  `approve_with_edits`, all edits applied; mandate: "hey can we go further and auto until the end this project"; evidence body sha256 `9ec9161d588a` (without this section)
- Design, amendment (who meets whom at a joining, one open risk): approved by advisor (Claude Opus 5.6 xhigh, task repeat-gate-join-repeat, round 1), 2026-12-25, verdict
  `approve_with_edits`, all edits applied; mandate: "hey can we go further and auto until the end this project"; evidence body sha256 `2c7fef1c114d` (without this section)
- Design, amendment (a cut can be two records): approved by advisor (Claude Opus 5.6 xhigh, task repeat-gate-t03-readings, round 1), 2026-12-25, verdict
  `approve_with_edits`, all edits applied; mandate: "hey can we go further and auto until the end this project"; evidence body sha256 `20ee4fb74f68` (without this section)
- Design, amendment (what two devices can leave twice, what a deletion takes): approved by advisor (Claude Opus 5.6 xhigh, task repeat-gate-t03-two-devices, round 2), 2026-12-25, verdict
  `approve_with_edits`, all edits applied; mandate: "hey can we go further and auto until the end this project"; evidence body sha256 `6fc4fcfdf890` (without this section)
- Design, amendment (when a name changes): approved by advisor (Claude Opus 5.6 xhigh, task repeat-gate-t03-six, round 3), 2026-12-25, verdict
  `approve_with_edits`, all edits applied; mandate: "hey can we go further and auto until the end this project"; evidence body sha256 `90c06b1fab34` (without this section)
- Design, amendment (two parts of the same day): approved by advisor (Claude Opus 5.6 xhigh, task repeat-gate-t03-twins, round 4), 2026-12-25, verdict
  option D, all texts applied; mandate: "hey can we go further and auto until the end this project"; evidence body sha256 `6bd2a551dae0` (without this section)
- Design, amendment (the same date changed in two parts of the same day): approved by advisor (Claude Opus 5.6 xhigh, task repeat-gate-t03-same-name-note, round 5), 2026-12-25, verdict
  option A, the text applied; mandate: "hey can we go further and auto until the end this project"; evidence body sha256 `df7f70cbbffc` (without this section)
- Design, amendment (a part that shows no date): approved by advisor (Claude Opus 5.6 xhigh, task repeat-gate-t03-empty-part, round 6), 2026-12-25, verdict
  another option than those asked, the texts applied; mandate: "hey can we go further and auto until the end this project"; evidence body sha256 `0252852c801b` (without this section)
- Design, amendment (who meets whom at a joining, seven cases): approved by advisor (Claude Opus 5.6 xhigh, task repeat-gate-joining-cases, round 1), 2026-12-25, verdict
  `approve_with_edits`, all edits applied; mandate: "hey can we go further and auto until the end this project"; evidence body sha256 `cc2294da85d7` (without this section)
- Design, amendment (what is typed on dates that another device takes away): approved by advisor (Claude Opus 5.6 xhigh, task repeat-gate-last-date, round 1), 2026-12-26, verdict
  both limits accepted, all texts applied; mandate: "hey can we go further and auto until the end this project"; evidence body sha256 `560b38632d8c` (without this section)
- Design, amendment (what two or three devices can lose on the dates of a series): approved by advisor (Claude Opus 5.6 xhigh, task repeat-gate-families, round 2), 2026-12-26, verdict
  the eight cases accepted without a repair, all texts applied; mandate: "hey can we go further and auto until the end this project"; evidence body sha256 `39927ce40a96` (without this section)
- Design, amendment (two more ways to lose a text already hidden): approved by advisor (Claude Opus 5.6 xhigh, task repeat-gate-families-ab, round 4), 2026-12-26, verdict
  both accepted, all texts applied; mandate: "hey can we go further and auto until the end this project"; evidence body sha256 `bd633e22ee61` (without this section)
- Design, amendment (which event an open screen acts on): approved by advisor (Claude Opus 5.6 xhigh, task repeat-gate-open-date, round 5), 2026-12-26, verdict
  accepted with changes, all applied; mandate: "hey can we go further and auto until the end this project"; evidence body sha256 `309c73774250` (without this section)
- Design, amendment (ten cases of two devices accepted without a repair, news asked when an event is opened; the exact copy leaves the search of an open screen, as the verdict of round 5 asks
  when a review finds a hole in it): approved by advisor (Claude Opus 5.6 xhigh, task repeat-gate-ten-risks, round 6), 2026-12-26, verdict
  `approve_with_edits`, all texts applied; mandate: "hey can we go further and auto until the end this project"; evidence body sha256 `1aa7044fd158` (without this section)
- Design, amendment (a changed date that two parts give, a note typed on an event that shows once): approved by advisor (Claude Opus 5.6 xhigh, tasks repeat-gate-two-owners and
  repeat-gate-note-once, round 7), 2026-12-26, verdict `approve_with_edits`, texts of the advisor applied; mandate: "hey can we go further and auto until the end this project"; evidence body sha256 `5d5a3241acd8` (without this section)
- Design, amendment (what arrives late after two parts of the same day separated; hidden dates that join an account): approved by advisor (Claude Opus 5.6 xhigh, task repeat-gate-late-date, round 8),
  2026-12-26, verdict `revise`, texts of the advisor applied, the line on hidden dates written after the change it had approved; mandate: "hey can we go further and auto until the end this project"; evidence body sha256 `52b7ebbb9ddc` (without this section)
- Design, amendment (the day of a changed date that is deleted beside the one kept by "Jamais"; a deleted date that shows again after a deletion taken back): approved by advisor (Claude Opus 5.6 xhigh,
  task repeat-gate-freed-day, round 9), 2026-12-26, verdict `revise`, texts of the advisor applied; mandate: "hey can we go further and auto until the end this project"; evidence body sha256 `bdff1b29208c` (without this section)
- Design, amendment (more cases of two devices that change one series, the words of the account screens for a series): approved by advisor (Claude Opus 5.6 xhigh, task repeat-gate-last-date, round 10),
  2026-12-26, verdict `revise`, texts of the advisor applied; mandate: "hey can we go further and auto until the end this project"; evidence body sha256 `3f5d9b1fdf12` (without this section)
- Design, amendment (what an open form follows, what two devices can still leave): approved by advisor (Claude Opus 5.6 xhigh, task repeat-gate-last-date, round 11), 2026-12-27, verdict
  `revise`, texts of the advisor applied; mandate: "hey can we go further and auto until the end this project"; evidence body sha256 `809133b28535` (without this section)
