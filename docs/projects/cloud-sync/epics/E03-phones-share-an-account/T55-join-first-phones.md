---
kind: ticket
id: T55
epic: E03
status: planned
traces-to: [P01, P02, P04, P06, D01, D03, D04, D07]
depends-on: [T09, T10, T43, T26, T25, T27, T19, T16, T20, T21]
size: L
confidence: medium
---

# T55: [timecalendar] Joining the phone: a second phone shows what the first one has

## Outcome

A phone signs in and confirms, its data goes up. An empty phone signs in, everything comes down. Later edits follow in both directions, for the five kinds.

## Scope

- The real session, storage, engine and server take the place of the stand-ins in the runner.
- The two simple cases: the account does not exist yet, and the phone is empty. A phone with data and an account with data stop at "not available yet" until T56.
- The list of T52 is empty: tasks, marks, events, subjects and calendars all go through the write function, and through the queue. From this merge on, CI accepts a public build.
- The phone uses the form rules of T13 and the task rules of T14 when they are in `client-core/`, and its copies are deleted.
- The simulator runs with the storage of the phone on SQLite.
- A joining that did not end is tried again at the usual moments of a sync, through `getJoining`, while the phone is
  signed in and no joining sheet is open. If a question comes back, it waits on the account screen: no sheet opens by
  itself, and the earlier answer is not reused. `otherAccount` is not tried again while the app stays
  open. The next start asks once and says it again.
- The findings of the review of the group.
- Three pull requests. Part 1 joins the account (#825). Part 2 brings the shared rules of tasks and forms. Part 3
  shortens the wait of a touch when records arrive. First, the calendar builds its pages once per arrival (today twice
  when a subject is among the records). Then a tab that is not shown does not redraw, with the setting `activityEnabled`
  of expo-router. This setting is kept only if changing tab shows the right data at once and keeps the place in the
  list, on Android and on the iPhone simulator, also without an account. There is no third repair: if the limit is still
  passed, write the number and ask the advisor. T56 and T40 wait for parts 1 and 2 only. Part 3 is merged before the
  first session on real phones.

## Definition of done

- An edit sent by one phone is on the other within ten seconds of opening it.
- Without an account, the app behaves as before: no request, the same start times. The three nightly journeys pass on
  Android on a temporary branch with #825 and #724, or the pull request says why this run was not possible. They then
  pass on Android and iPhone in the first nightly run of a `main` that has #724, #825 and #855. Until that run is green,
  this line stays open. It holds every public build, the 4.0.0 candidate included. It does not hold the merge.
- An accepted change stops protecting its field. One that waits or was refused keeps the student's text on screen.

## Acceptance and verification

- Two emulators on one account and one local environment: each of the five kinds, both directions, airplane mode.
- Kill during a download, hotel Wi-Fi page instead of an answer, 413, storage full.
- An update from the previous preview build, and an import from the old Flutter app, with a full database, then sign-in.
- The app opens as before during a real first download of 865 records. With the joining sheet open, until the classes are
  loaded, the longest wait of a touch is 1 s at most (CI emulator, median of 7 rounds). Above that, make the screens draw
  once per arrival and measure again. If it is still above, write the number in the pull request and ask the advisor.
- When 10 records arrive (events, tasks and subjects, with the full student of these measures), the longest wait of a
  touch is 1 s at most, with Calendar in front and with Home in front (CI emulator, median of 7 rounds each, no pull to
  refresh in the script). Part 1 does not meet it: 1.2 s with Calendar in front, against 0.1 s when nothing arrives.
  Part 3 owns this line.
- Part 3: a test with the real `useCalendarWindow` and `usePagePresenter` counts the page builds when an event, a task
  and a subject arrive together. It fails before the repair and finds one build after it.
- [Annuler] touched while the download is written: the student is signed out with nothing changed, or sees the end page.
  Never a closed sheet with the data joined.
- App killed before a joining ends: it goes on at the next start, and the account screen does not offer to sign in.
- The times of T10 and these two waits on a real phone, signed out and signed in. If no phone is connected, they are read in the first session on real phones ([roadmap.md](../../roadmap.md)), before the 4.0.0 candidate.
  On the reference phone (OnePlus 6), the limit for 10 records is 1 s. The same wait is read next to it when a school
  refresh brings changed classes without an account. Above 1 s, ask the advisor before volunteers are invited. This line
  holds neither T39 nor a 4.0.0 where accounts are hidden.

## Product QA

QA: required. Two devices on a local environment, all five kinds, airplane mode. An iPhone simulator for one of them when a Mac is available, otherwise the epic says that it is still to do.

## Likely work sites and reading

- `mobile/src/features/sync/`, `account/`
- [X05](../../research/X05-mobile-capture-spike.md), [design.md](../../design.md) "When a device syncs"

## Size and confidence drivers

The first ticket where every part of the phone meets. It may start with the kinds that are ready.
