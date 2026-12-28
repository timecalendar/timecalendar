---
kind: ticket
id: T07
epic: E01
status: planned
traces-to: [P02, P03, P04, P05]
depends-on: [T04, T05]
size: L
confidence: medium
---

# T07: The watch app shows the day in one scroll

## Outcome

The student opens the app: the next class with its time, name and room is on the first screen, and the crown goes through the rest of the day and the days after.

## Scope

- The receiver: the session on the watch, one writer, the file in the App Group, the background task ended only after the file is stored, the face asked to redraw only when the file changed. In test builds, its steps and the redraws of the face go back to the iPhone, by the way that T09 receives, and join the recorder.
- The watch reports the revision it holds (`kept`) to the iPhone after each document, kept or refused, in every build.
- The list: the class in progress as a small card, the next class, the rest of the day, free periods of an hour or more, the days after, and the events of a whole day where they never push the first class away.
- The details of one class: full name, room, hours, teacher, tasks left, exam.
- A day with an event that could not be read (`AgendaRow.notCertain`) says to open the iPhone, and never that it is free.
- The messages: nothing received yet, no class, old data, end of the data, locked, an update is needed.
- French and English, the largest text, VoiceOver, the dimmed screen.

## Definition of done

- On the 40 mm watch, the first screen shows the next class with its time, name and room, with no press and no scroll, also with the class in progress above it.
- Each state has a picture made by the CI, in the smallest and the largest size, both languages, and the usual and largest text.
- No long name hides a room.
- Names and rooms are marked private, and a test checks the contrast on black of every colour that the iPhone can send.

## Acceptance and verification

- Pictures from fixed documents and hours: before, during and after a class, two classes together, a free afternoon, the evening, a weekend, a holiday, an exam, no room, no name, old data, nothing received.
- Tests of the receiver: two documents in disorder, a document of an unknown version, a full disk, the watch locked after a restart.
- The author looks at the pictures beside Google Calendar and Apple Calendar before the review, and says what is weaker.

## Product QA

QA: required, early: the pictures are looked at by a second model before the merge, for reading at a glance. The journeys are J2, J3 and J5.

## Likely work sites and reading

- `mobile/watch/app`, `mobile/watch/core`, the colours and cards of `mobile/modules/schedule-widget/widget-ios/`
- [design.md](../../design.md#what-each-screen-must-respect)

## Size and confidence drivers

SwiftUI on a small screen with real names of classes. It is seen only through pictures of the CI.
