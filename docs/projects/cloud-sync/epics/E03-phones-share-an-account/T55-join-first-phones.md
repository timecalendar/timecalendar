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
  itself, and the earlier answer is not reused. `otherAccount` is never tried again.
- The findings of the review of the group.

## Definition of done

- An edit sent by one phone is on the other within ten seconds of opening it.
- Without an account, the app behaves as before, and every journey of the nightly tests passes.
- An accepted change stops protecting its field. One that waits or was refused keeps the student's text on screen.

## Acceptance and verification

- Two emulators on one account and one local environment: each of the five kinds, both directions, airplane mode.
- Kill during a download, hotel Wi-Fi page instead of an answer, 413, storage full.
- An update from the previous preview build, and an import from the old Flutter app, with a full database, then sign-in.
- The app opens as before during a real first download of 865 records. With the joining sheet open, until the classes are
  loaded, the longest wait of a touch is 1 s at most (CI emulator, median of 7 rounds). Above that, make the screens draw
  once per arrival and measure again. If it is still above, write the number in the pull request and ask the advisor.
- When 10 records arrive, that wait is at most 0.2 s longer than when nothing arrives.
- [Annuler] touched while the download is written: the student is signed out with nothing changed, or sees the end page.
  Never a closed sheet with the data joined.
- App killed before a joining ends: it goes on at the next start, and the account screen does not offer to sign in.
- The times of T10 and these two waits on a real phone, signed out and signed in. If no phone is connected, they are read in the first session on real phones ([roadmap.md](../../roadmap.md)), before the 4.0.0 candidate.

## Product QA

QA: required. Two devices on a local environment, all five kinds, airplane mode. An iPhone simulator for one of them when a Mac is available, otherwise the epic says that it is still to do.

## Likely work sites and reading

- `mobile/src/features/sync/`, `account/`
- [X05](../../research/X05-mobile-capture-spike.md), [design.md](../../design.md) "When a device syncs"

## Size and confidence drivers

The first ticket where every part of the phone meets. It may start with the kinds that are ready.
