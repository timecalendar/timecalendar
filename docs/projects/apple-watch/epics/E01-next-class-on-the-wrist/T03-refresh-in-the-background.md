---
kind: ticket
id: T03
epic: E01
status: planned
traces-to: [P03, D02]
depends-on: [T01, T02]
size: L
confidence: medium
---

# T03: The iPhone refreshes itself when a class moves

## Outcome

A class moves, the notification comes, and the widget of the iPhone shows the new room without the app being opened.

## Scope

- Two pull requests. The first takes the reading and the refresh out of their hooks, changes nothing for the student, and starts as soon as an agent is free, without T01 or T02. The second is the background work.
- `refreshInBackground`, without React: opens the database, stops if data is being removed, the server is being changed or the old app's data is not imported yet, refreshes with `background: true`, reads, and gives the summary to the widgets and waits for it.
- One function reads the events with the student's choices (hidden classes, names, colours, exams, tasks, calendars shown), and the hooks of the widgets use it too.
- The refresh is taken out of its hook. The coordinator stays the only way to write classes: a pass that began after the message, and messages that arrive meanwhile share the next one.
- A pass made with `background: true` does not count for the 15 minutes of `freshness.ts`, and a normal refresh asked during it gets a full pass after it.
- The handler answers the daily message without an alert like the others. It ends when no other pass runs or waits, because React Native Firebase keeps one completion handler for all messages.
- One deadline of 20 seconds, a request of 10, and no transaction that starts after the deadline.
- A gate in the entry file, above the router, on iPhone only: when a message started the app and it was never active, the screens wait for the first time it is active. In doubt, the gate is open.
- The first steps of the root screen (database, import of the old app) move to a module that the root and the handler share, with one run for both.
- The native part gives, in all builds, the time of the message, whether it started the app in the background, and the state of the app now.
- The iPhone sends `refreshesInBackground`. Each step goes to the recorder. A failure goes to the error reports once per kind and per start, without content.

## Definition of done

- On the same database, the hooks and the function give the same summary, for a table of cases on a real SQLite.
- The refresh from a screen behaves as before: its tests pass without a change of what they expect.
- The server of T02 runs in preprod and in production, with its setting off, before this is merged. A server that does not know a field refuses the whole request, and the phone would lose its notifications.
- When a message starts the app, our code starts nothing else until the student opens it: no ordinary refresh, no search for an update, no sign-in, no sending of edits, no reminders planned. expo-updates still asks for an update by itself at each new start, as today. An app that was in memory keeps its screens and what they already do.

## Acceptance and verification

- Tests with a slow server, no network, an answer after the deadline, two and three messages within 25 seconds, the daily message with no change, a student who opens the app during the work, a message during a refresh from a screen, a removal of data under way, and an account whose edits wait: the timetable is refreshed, no edit is sent, and all are still there.
- Tests of the two refreshes that meet without a network: a message that comes while a refresh from a screen waits for the network, and a refresh from a screen that comes while the one in the background has no network.
- On a hosted Mac, from a message: the stored summary of the widgets has the new room, with the app suspended and stopped.
- Tests of the gate: closed only after a message in the background, open for an ordinary start that reads "background", open when the app becomes active or when the native part does not answer, never installed on Android.
- Tests with a cut removal of data, a cut change of server, an old app not imported yet, a database that cannot be read before the first unlock, and a handler called 13 and 22 seconds after the message.
- Two messages that overlap: React Native Firebase keeps one completion handler, so the end of one must not cut the other.
- On a hosted Mac, a window that connects by itself, then a message, then an opening by the icon, by a widget and by a notification: the right screen each time, once.
- Android gets no new behaviour from this ticket. Its widget keeps its tests. The phone journeys pass on both platforms, on the branch, for each of the two pull requests.

## Product QA

QA: deferred-to-epic E01. The check above on a hosted Mac is made before the merge: a simulator build, the server started from source with a calendar file that the test changes, and the message that this server wrote, given with `simctl push`. J1 covers the rest.

## Likely work sites and reading

- `mobile/src/features/calendar/data/sync/`, `mobile/src/features/calendar/data/events.ts`, `mobile/src/features/widgets/data/`, `mobile/src/app/_layout.tsx`
- `mobile/src/config/data-removal.ts`, `mobile/src/features/environment`, `mobile/src/features/account`

## Size and confidence drivers

The largest change of existing code, in files that Cloud sync and repeating events also change. The writes of the timetable must not move.
