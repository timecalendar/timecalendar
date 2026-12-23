---
kind: epic
id: E01
status: in-progress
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

## Definition of done

- Both demonstrations work with a preview build.
- The permissions of the Android release build are the same as before the epic.

## Tickets

- T01: The server knows which app is calling ([T01](T01-client-version.md))
- T02: The app holds the native parts sign-in will need ([T02](T02-native-parts.md))
