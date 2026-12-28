---
kind: epic
id: E01
status: done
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

### Result

Played on 2026-12-28 on `4df993899`, from `main`, by an agent that wrote none of the code. iPhone 17 Pro Max on iOS 26.5 paired with a 46 mm watch on watchOS 26.5, on a hosted Mac, with the server from source
([run](https://github.com/timecalendar/timecalendar/actions/runs/52204047235)). The coordinator read the pictures again. **No defect found.** Several steps were repaired while the run went on, so it is not one pass without a stop.

| Journey | Result |
| --- | --- |
| J1 | Passed. From the push to the new room on the watch, nobody touching the iPhone: 6 s with the app suspended, 13 to 15 s with the app stopped, 17 s for the daily message. One state failed four times on a very loaded Mac, then passed at the first try 25 minutes later |
| J2 | Passed on pictures, drawn again on this commit by the job that starts the watch app ([run](https://github.com/timecalendar/timecalendar/actions/runs/52193611274)). A press on the face opens the right class |
| J3 | Passed. Ten events of ten agree, and four hidden or renamed names appear nowhere. A hidden class leaves the watch in 1 s. After the erase, the app and the face are empty, and no name is left in the files of the watch |
| J4 | Passed on the same pictures, and by the tests of the rules of time |
| J5 | Passed. Without the switch, the archive has no trace of a watch. The iPhone journeys pass with the watch app ([run](https://github.com/timecalendar/timecalendar/actions/runs/52193790593)) and without it ([run](https://github.com/timecalendar/timecalendar/actions/runs/52195275721), second try). Both runs are red because of two jobs of the accounts, which do not concern the watch |
| J6 | Passed ([run](https://github.com/timecalendar/timecalendar/actions/runs/52235287156)). 28 starts by a message, opened by the icon, a link, a notification and a press on the widget, after the start and during it, with a window and without, and with an update over the air waiting: the right screen opened once, and the app never stayed on its splash. 13 ordinary starts beside them passed too. The first screen came 0.9 to 3.4 s after the opening. "Without a window" was imitated: the window was held back until the opening |

- **Ten seconds of P03:** the watch stored six changes of six within ten seconds (3 to 9 s). Four were surely on the screen in that time, the pictures of the two others cannot tell. On a more loaded Mac it took up to 58 s. The trial decides.
- **Reading test:** 57 answers by three judges, none wrong. **Comparison:** the day has a median of 7.5, against 6.7 for Google Calendar and 5.9 for Apple Calendar. The rectangle has 7.6, against 7.1 for Google. Apple publishes no picture of its own, so that one is not scored.
- **Recorder:** one change was followed from the message to "face prepared", in 2.1 s. The text was rebuilt from the files that the page reads, because the simulator does not give what it shares.
- **Channels:** both off. The last preview builds from `main`, at `20bd099b8`, are green on both platforms ([one](https://github.com/timecalendar/timecalendar/actions/runs/52184048528), [other](https://github.com/timecalendar/timecalendar/actions/runs/52184045665)). Nothing in the iPhone app without a watch changed in its native part since.
- **Repaired after it:** the card of a whole-day event did not show its place (#1083).
- **Left as it is:** the end of an exam and of the first of two classes together is in the details, because the list has no room for it. A whole-day event comes after the classes of its day, so that it never pushes the first class away. In the corner of a face with a 12-hour clock, "AM" is beside the room.

A simulator cannot give: the delivery by Apple and how often iOS wakes the app, the real time to the watch, an installed watch app (this answer was replaced), the battery, the screen with the wrist down, and the watch that follows the 24-hour clock of the iPhone. They are in the trial, with a real message that starts the stopped app before a press on its notification.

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
