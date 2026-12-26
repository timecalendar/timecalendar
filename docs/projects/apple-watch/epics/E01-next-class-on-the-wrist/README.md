---
kind: epic
id: E01
status: planned
traces-to: [P01, P02, P03, P04, P05, D01, D02, D03]
depends-on: []
---

# E01: The next class on the wrist

## Outcome

A student raises their wrist and reads which class is next, in which room and at what time. It is what their iPhone shows, also after the school moved a class, and also with the iPhone at home.

## Demonstration

On simulators, from one commit of `main` built with the switch on: a timetable is imported on the iPhone and read on the watch. A class is hidden on the iPhone and leaves the watch. A class moves on the server, and the widget of the
iPhone and the document of the watch have the new room without the iPhone app being opened. The pictures of the face follow a day of five classes.

## Integrated QA

QA: required, on simulators, after the nine tickets and their repairs are merged. What only real devices can show is the trial, in [After delivery](../../roadmap.md#after-delivery).

| Journey | Tickets |
| --- | --- |
| J1. A class moves on the server. The iPhone app is suspended, then stopped by the system: the widget of the iPhone and the document for the watch have the new room. The same with the daily message, which shows nothing | T01, T02, T03, T06, T09 |
| J2. A day of five classes on the face and in the app, minute by minute: before, 9 and 11 minutes after a start, a free period, two classes together, the last one, the evening, the next day | T04, T07, T08 |
| J3. Hidden class, renamed subject, colour, exam, personal and repeating event, two calendars: the same on the iPhone and on the watch. Then the data is erased on the iPhone, and the watch is empty | T03, T06, T07, T09 |
| J4. No news for 14 days: the sign of old data after three days, the end of the data, and never "no class" for a day that is not covered | T04, T07, T08 |
| J5. The build: with the switch off, the iPhone app is the one of before. With it on, the archive is complete, and the iPhone journeys pass | T05, T06, T07, T09 |
| J6. The app is started by a message, then opened by hand, by a link, by a widget and by a notification, before, during and after that start, with an update over the air waiting | T01, T03 |

**How it is played.** The server runs from source on the hosted Mac, with a calendar file that the test changes, and the message it wrote is given with `simctl push`. An iPhone and a watch simulator are paired and tried once, first, and give the ten seconds
of P03. If they are not reliable, the bytes that the iPhone gave to its session are placed in the receiver of the watch, and the result says so.

**Reading test and comparison of [P05](../../product.md#p05-it-feels-made-for-the-watch):** three judges from different models, who do not know which app is ours.

## Definition of done

- The six journeys pass on one commit of `main`, with the commits and simulators written here. A state that a simulator cannot give, as T01 proved it, is named here and is in the trial instead.
- Every answer of the reading test is right, and our median is at least the best of the two others on the screens that can be compared.
- Both channels are still off, and the last preview build made from `main` is green.
- The recorder works from end to end on a simulator, so the trial needs only a build.

## Tickets

- T01: A message starts the app without a window (`T01-start-without-a-window.md`)
- T02: The server wakes the phones that can use it, and answers them cheaply (`T02-the-server-wakes-the-phone.md`)
- T03: The iPhone refreshes itself when a class moves (`T03-refresh-in-the-background.md`)
- T04: The document, and the rules of time in Swift (`T04-rules-of-time.md`)
- T05: The iPhone app can contain a watch app (`T05-the-watch-app-in-the-build.md`)
- T06: The iPhone sends the timetable to the watch (`T06-the-iphone-sends.md`)
- T07: The watch app shows the day in one scroll (`T07-the-day-on-the-watch.md`)
- T08: The next class is on the watch face (`T08-the-watch-face.md`)
- T09: The iPhone can talk to a watch (`T09-the-sender.md`)
