---
kind: decision
id: D02
status: approved
traces-to: [P01, P03]
---

# D02: The server's message wakes the iPhone app

## Context and evidence

The server sends an alert when a class moves, without `content-available`, so iOS never starts the app for it, and the iPhone widgets and the watch would keep the old room.
With this field, iOS calls the app for up to about 25 seconds, also for a message that shows an alert ([React Native Firebase](https://rnfirebase.io/messaging/usage)). Apple does not promise it. It
does not happen when the student closed the app by hand, or turned off Background App Refresh. Two cases differ:

- **Suspended:** the app is in memory, its handler exists, and its screens are mounted.
- **Stopped by iOS:** the app starts again. Expo SDK 58 starts React Native when a window connects, so there may be no JavaScript to answer. The handler is also registered inside the root screen.
  iOS may also connect a window by itself during such a start, while the app stays in the background. One developer saw it for a message on iOS 27.2 ([Apple forum](https://developer.apple.com/forums/thread/856301)). Another saw a start in the background with no JavaScript for 68 minutes on the same version ([Expo](https://github.com/expo/expo/issues/52878)). Apple promises neither. With a window, Expo mounts the whole root screen although nobody opened the app.

The timetable reaches the widgets through React hooks, with a delay that ends only when the student leaves the app. Starting the whole root screen would also run sign-in, the queues of edits, reminders and the search for an update of the app.

On the server, each refresh by the app also reads from the school the student's other calendars that are due, and counts the student as active. A calendar that nobody opened for 14 days is no longer refreshed.

## Choice

- **The server** adds `content-available` to alerts about the timetable, for subscriptions that say they can use it, and behind a setting.
- **The handler** is registered in the entry file of the app, before the router.
- **Stopped by iOS:** a small native part acts only when this message arrives in the background and no React host exists. A normal launch never runs it. It starts expo-updates, waits for its bundle, then starts the React host without a surface. No screen is mounted. A window that connects before, during or after this start gets its screen when the student opens the app, in the same JavaScript. If this cannot work, the part is removed, only a suspended app refreshes, and the trial decides on the notification service extension.
- **The screens wait for the student.** When a message starts the app on an iPhone, with or without a window, the entry file mounts nothing of the router until the app is active for the first time. The app then goes on like an ordinary start, with the link or the notification that opened it. A start without such a message never meets this gate. When the state is not known, the gate is open.
- **One function without React, `refreshInBackground`,** for both cases: open the database, stop there if data is being removed, the server is being changed or the old app's data is not imported yet, refresh,
  read the events with the student's choices, and give the summary to the widgets and the document to the sender, and wait for both. The reading is taken out of the hooks, which then use it too.
  It shares the first steps of the root screen, which run once for both. It reads by itself what a cut removal of data, a cut change of server or a missing import left on the disk.
  A test on a real database proves that the hooks and the function give the same content.
- **A light request.** The function asks the server with `background: true`: the answer comes from what is stored, with no visit to a school, and the student is not counted as active. It does not count for the 15 minutes of `freshness.ts`, and a normal refresh asked during it gets a full pass after it.
- **One refresh at a time.** The existing coordinator (`sync.ts`) stays the only path that writes classes. The handler asks for a pass that began after the message (`freshAfterCurrent`), and messages that arrive meanwhile share the next one.
- **One deadline,** 20 seconds after iOS gave the message, a time that the native part writes down. With less than 5 seconds left, the function does nothing. No random wait, the request is given up in time, and no transaction starts after it. The request has 10 seconds. The handler ends when the widgets and the sender have the result and no other pass runs or waits, or at the deadline. React Native Firebase keeps one completion handler for all messages.
- **Once a day,** early in the morning and spread over an hour, the server sends these subscriptions a message with `content-available`, no alert and priority 5. The same handler answers, so a quiet week does not look like old data.

## Options considered

- **A notification service extension**, a small Swift program that iOS starts for each alert, even when the app was closed by hand. It is the most reliable start. It cannot run our
  rules or write our database, and a message about several changes contains only their number. It stays the next step if the trial fails.
- **Start the whole root screen, or a small second one, without a window.** Less code to move. The first runs everything the app does at start, for a student who did not open it. The second still has to guess when the hooks have finished.
- **Let the root screen run when iOS connects a window.** No new code. But each message would start an ordinary refresh, the sign-in and the queues of edits, and starts that iOS cuts can end the session of the student.
- **Hold the window back in Swift.** A mistake there shows a black screen that only a new version in the stores repairs.
- **Widget push of iOS 26 and watchOS 26.** It asks a face to redraw, and brings no content. The server would need its own link to Apple and a token for each face, and older watches are left out.
- **Regular refreshes, with `expo-background-task`.** iOS chooses the hour, often at night, so a room that changes at 9:00 would be right the next day. It would help the students without notifications. It adds a permission of the system and
  cannot be tested in a simulator. It is left out: the daily message does this with the start we already build.

## Tradeoffs and consequences

- The iPhone widgets are repaired for everyone, with or without a watch.
- A student without notifications has the timetable of the last time they opened the app, and the watch shows its age after three days.
- A student who reads only the watch for 14 days is no longer active, as today, and the watch says that its data is old.
- Each change of a timetable makes the iPhones of a group ask the server in the same minutes. It answers from what it just stored, so no school is asked again.
- The first screen after a start by a message can come a little later, because it is built when the student opens the app.
- If the trial never sees a start without a window, the native start is removed and the gate stays.
- We own a small native start that Expo does not document. A new Expo version must pass its test.

## Approval

- D02: approved by advisor (Claude Opus 5.6 xhigh, task watch-gate-design-r1, round 1),
  2026-12-26; verdict `approve_with_edits`, all edits applied; mandate: "auto until the end"; evidence: body sha256 `d09243985bbd`
- D02, amendment (the screens wait for the student): approved by advisor (Claude Opus 5.6 xhigh, task watch-e01-D02-advisor-window, round 1),
  2026-12-27; verdict `approve_with_edits`, all edits applied; mandate: "auto until the end"
