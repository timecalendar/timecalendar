---
kind: design
status: approved
---

# Before version 4: target

## Why the launch depends on the server

Production runs the server of 2026-12-11 (`c7e9d910`). The app on `main` needs a newer one:

| What v4 says or does | Server on `main` | Server in production |
| --- | --- | --- |
| Removing a calendar "deletes them from our servers" (`mobile/store/data-safety.md`) | `POST /v1/calendars/delete`, since #706 | No such route |
| Turning notifications off "deletes the token from both server and device" | `POST /notification-subscription/unsubscribe`, since #706 | No such route |

So the server is promoted before v4.0 is submitted. With #706 as it is, anybody who holds a calendar can then delete it
for everyone, and the daily job that deletes calendars unused for 365 days runs for the first time. T03 corrects both,
along with the sentence of the Data safety form and of the privacy policy. The rule is the one of the
[cloud sync decision on calendars](../cloud-sync/decisions/).

## The native parts

Measured on a copy of `main` ([N01](research/N01-native-parts.md)):

- **iOS already answers to `fr.samuelprak.timecalendar://`.** Expo adds the app's identifier by itself. Only Android
  misses it.
- **`expo-secure-store` changes nothing a student or a reviewer can see:** no Face ID text, no biometric permission, and
  our backup rules stay in place.
- **The version with accounts can still have its own update channel** when both apps hold the same native parts. One
  configuration file separates them, on the real project.

Merging T02 changes the native fingerprint, so preview testers receive a new build instead of an update.

## The version header

`TimeCalendar-Client: TimeCalendar/4.0.0 (ios; build=57; channel=production)`. The server never refuses a request because
of it, and ignores the parts it does not know, so a later version can add some. It becomes one metric by platform and
version, without any identifier.

## Approval

- Design: approved by human (Samuel Prak), 2026-12-23;
  T3 Code thread "Local vs. Cloud Sync": "approve"; evidence `design.md` body sha256
  `f0b96b5b9ebd`
