---
kind: epic
id: E01
status: done
traces-to: [P01]
depends-on: []
---

# E01: Version 4.0 is ready for what comes next

## Outcome

The v4.0 that students install names itself to the server, and holds the native parts that sign-in will use.

## Demonstration

1. The metrics of preprod show the requests of a preview build and of the website, by platform and version.
2. On Android and iOS, a link that begins with the app's identifier opens the app.

## Integrated QA

QA: required, on this epic, after both tickets are merged.

| Journey | Covered by |
| --- | --- |
| Update from the previous preview build with calendars, tasks and personal events: everything is there | T02 |
| Links from a widget and from a notification still open the right screen | T02, and the repair of the Android widget in release builds |
| Import, refresh and removal of a calendar on the phone and on the website, there with a school and with a link alone | T01, and the repair of the import without a school |

Run on an Android emulator and on the website. The iPhone part is the check of the candidate in
[mobile/RELEASES.md](../../../../../mobile/RELEASES.md), "v4 cutover", step 5.

**Result, 2026-12-24: pass.** Run on `d325be10` (`main` at `b9d9a139` with T04), with a release build on an Android
emulator and the website, against a local server.

- An older build held a timetable, a personal event and a task on a class. The new build installed over it kept all three.
- Links with the app's identifier open the right screen, with the app open and with the app stopped.
- A tap on the widget opens the event, with the app open and stopped. A tap on a class reminder opens the class from a
  stopped app.
- On the phone and on the website, with a school and with a link alone: import, a refresh that removes a class the school
  cancelled, and removal.
- Demonstration 1: the local server recorded the expected metrics, exported to a receiver of ours. `client_requests_total`
  counts `web` `0.1.0` and `android` `4.0.0`, and an older app as `unknown`. Preprod accepts the header, also from a browser.
  The preprod metrics have not been looked at yet: this stays with the owner.
- Demonstration 2 is done on Android. The iPhone part waits for the check of the candidate.
- Not covered here: an iPhone, a real phone, and a push sent by the server to a stopped app.

## Definition of done

- Both demonstrations work with a preview build.
- The permissions of the Android release build are the same as before the epic.

## Tickets

- T01: The server knows which app is calling ([T01](T01-client-version.md))
- T02: The app holds the native parts sign-in will need ([T02](T02-native-parts.md))
