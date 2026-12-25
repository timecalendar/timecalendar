---
kind: design
status: approved
---

# Before version 4: target

## Why the launch depends on the server

> Update of 2026-12-24: production now runs `541e0f71a`, which contains #706, T01, T03 and the website part of T05. No
> further promotion is needed for this project. What follows describes the state before.

Production runs the server of 2026-12-11 (`c7e9d910`). The app on `main` needs a newer one:

| What v4 says or does | Server on `main` | Server in production |
| --- | --- | --- |
| Removing a calendar "deletes them from our servers" (`mobile/store/data-safety.md`) | `POST /v1/calendars/delete`, since #706 | No such route |
| Turning notifications off "deletes the token from both server and device" | `POST /notification-subscription/unsubscribe`, since #706 | No such route |

So the server is promoted before v4.0 is submitted.

> Update of 2026-12-24: removing a calendar no longer deletes our copy at once. Since #744 the app removes it from the device
> only, because several devices may use one copy ([Cloud sync](../cloud-sync/README.md)). Our copy goes after 365 days without
> use, or when support deletes it (`server/src/scripts/delete-calendar.ts`). The policy and the store files say so. The first
> line of the table above quotes the text of before.

The promotion also starts the daily job that deletes calendars nobody opened for 365 days, which the privacy policy
announces. Each refresh from the phone, the website or the Flutter app counts as an opening. Setting `DATA_RETENTION_CRON`
to an empty value switches the whole job off.

## The native parts

Measured on a copy of `main` ([N01](research/N01-native-parts.md)):

- **iOS already answers to `fr.samuelprak.timecalendar://`.** Expo adds the app's identifier by itself. Only Android
  misses it.
- **`expo-secure-store` changes nothing a student or a reviewer can see:** no Face ID text, no biometric permission, and
  our backup rules stay in place.
- **Two versions with the same native parts can still have separate update channels,** if one is needed one day. One
  configuration file separates them, on the real project.

Merging T02 changes the native fingerprint, so preview testers receive a new build instead of an update.

## The version header

`TimeCalendar-Client: TimeCalendar/4.0.0 (ios; build=57; channel=production)`. The server never refuses a request because
of it, and ignores the parts it does not know, so a later version can add some. It becomes one metric by platform and
version, without any identifier.

## Approval

- Design: approved by human (owner), 2026-12-23;
  T3 Code thread "Local vs. Cloud Sync": "approve"; evidence `design.md` body sha256
  `f0b96b5b9ebd`
- Amendment (the ticket about removing a calendar belongs to Cloud sync): approved by human (owner), 2026-12-23;
  T3 Code thread "Local vs. Cloud Sync": "Can I move this ticket to the cloud sync project?" "yes."
- Amendment (4.0.0 contains Cloud sync and waits for it): approved by advisor (Claude Opus 5.6 xhigh,
  task cloud-sync-gate-parallel-roadmap-r1, round 1),
  2026-12-24, verdict `approve_with_edits`,
  required edits applied; mandate: "auto until the end", given with "just rework on the roadmap before"; evidence #737 at `06ecb932`,
  the edits in the commits after it
