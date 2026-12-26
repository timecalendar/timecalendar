---
kind: ticket
id: T08
epic: E01
status: planned
traces-to: [P01, P03, P05]
depends-on: [T04, T05, T07]
size: L
confidence: medium
---

# T08: The next class is on the watch face

## Outcome

Without opening anything, the student reads which class is next, in which room and at what time.

## Scope

- One widget in the four shapes. The rectangle shows the hour, then the name, then the room, and the name is the largest. The small ones show the hour and the room.
- What a shape does with a room that does not fit, no room, several classes together, the last class, the evening, old data and the end of the data.
- The timeline from the instants of the core, asked again before it ends.
- The same card in the stack of widgets, which rises before a class.
- Names and rooms marked private. Before the first unlock after a restart, the face says that the watch is locked, not that the timetable is missing.
- Coloured faces, the dimmed screen, VoiceOver, both languages. A press opens the class in the app.

## Definition of done

- Each line of the table of moments has a picture of each shape, made by the CI, and shows what the core says.
- No shape shows the logo alone when a class is coming, and none shows a cut room as a whole one.

## Acceptance and verification

- Pictures of the four shapes on the smallest and the largest watch, in colour, in one colour and dimmed.
- Seven days played from one stored file, without a new document: the content of the entries follows the table, across a midnight and a weekend.
- The rectangle beside the ones of Google Calendar and Apple Calendar, with what is weaker.

## Product QA

QA: required, early: a second model reads the pictures of the four shapes and says which class, where and when. The journeys are J2 and J4.

## Likely work sites and reading

- `mobile/watch/widget`, `mobile/watch/core`, `mobile/modules/schedule-widget/widget-ios/`
- [design.md](../../design.md#the-rules-of-time)

## Size and confidence drivers

The main surface of the project, with the least space. The real watch may behave differently from the simulator, which the trial will show.
