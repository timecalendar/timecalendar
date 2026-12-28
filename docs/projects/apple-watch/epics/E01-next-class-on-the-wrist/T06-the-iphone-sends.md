---
kind: ticket
id: T06
epic: E01
status: planned
traces-to: [P03, P04, D01]
depends-on: [T03, T04, T09]
size: M
confidence: medium
---

# T06: The iPhone sends the timetable to the watch

## Outcome

Each change of the timetable on the iPhone, from a screen or from a message, leaves for the watch as one whole document.

## Scope

- `mobile/src/features/watch`: the document of 14 days from the same reading as the widgets, its age, its revision, the last days left out when it is too large, and when to send and by which of the three ways.
- The watch in the list of stores to erase, and in the change of server. It never makes them wait.
- The document is sent by `refreshInBackground` too, with its steps in the recorder. A failure to send goes to the error reports once per kind and per start, without content.
- Two lines in the help: how to add the class to the watch face, and why an app closed by hand no longer refreshes. Shown only when a watch has the app.

## Definition of done

- One table of cases gives the same classes, names, colours and exam marks in the summary of the widgets and in the document.
- Without a watch, nothing is computed or sent.

## Acceptance and verification

- Tests of the content with 25 classes a week, two calendars with one hidden, renamed subjects, personal and repeating events, whole days, exams, and 1,500 events.
- Tests of the age: a calendar with no class in the document does not make it old, a school that is down does, and a school that publishes an empty calendar during the holidays does what the design says, with the result written in the pull request.
- Tests with a false sender: no watch, no app on it, not reachable, budget used, another watch, a failure then a new try.
- The next revision is the largest of the clock, the last revision plus one, and the revision that the watch reports (`keptRevision`) plus one. When the watch reports a higher one than the last sent, the document leaves again.
- When the watch reports an older one than the last sent, or none, the last document leaves again at the next occasion: a watch with a full disk could not store it. An empty document after an erase is sent again too, and no timer is made for it.
- An event with broken hours is sent, not hidden, until both of its days are over. Only the ones that the database of the phone holds: the sync drops a school class with reversed hours on the phone too, and the watch does not contradict the phone.
- Erasing the data sends an empty document with a higher revision, and an older one that arrives later changes nothing.
- `stores.test.ts` knows the new module.

## Product QA

QA: deferred-to-epic E01. No build has a watch app yet. J1, J3 and J5 exercise it.

## Likely work sites and reading

- `mobile/src/features/widgets/data/`, `mobile/src/features/account/data/leaving/erase-phone.ts`, `mobile/src/features/environment/data/participants.ts`. No native file: the sender of T09 is used as it is
- [design.md](../../design.md#data-and-contracts)

## Size and confidence drivers

The content is close to the one of the widgets. The rules of sending have many cases, and only a part can be tried in a simulator.
