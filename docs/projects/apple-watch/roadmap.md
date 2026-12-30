---
kind: roadmap
status: approved
---

# Roadmap

One epic, 9 tickets.

## Sequencing principles

1. **What may fail comes first:** the start of the iPhone app without a window (T01) and the watch app inside the generated project (T05).
2. **What is shared comes with it:** the document and the rules of time (T04), the server (T02), and the module that talks to the watch (T09). These five start together.
3. **Everything merges with the watch app off.** 4.0.0 never waits for the watch.
4. **What every iPhone build receives stays out of the launch:** T01, T03, T06 and T09 are never merged between the first production candidate of 4.0.0 given to the team and the end of its rollout. Repairs of 4.0.0 are built from `main`, so they would carry them. Merged before it, they are in 4.0.0, and no phone refreshes in the background there, because the setting of T02 is off in production. So agents take these four, and T02, before the others. If the candidate comes first, they wait for the end of its rollout, and the trial waits with them.
5. **The trial on real devices does not hold the code.** It holds the stores.

## Epic order and dependencies

1. E01: The next class on the wrist ([README](epics/E01-next-class-on-the-wrist/README.md))

| Ticket | Depends on | Size |
| --- | --- | --- |
| [T01](epics/E01-next-class-on-the-wrist/T01-start-without-a-window.md) A message starts the app without a window | | L |
| [T02](epics/E01-next-class-on-the-wrist/T02-the-server-wakes-the-phone.md) The server wakes the phones that can use it | | L |
| [T04](epics/E01-next-class-on-the-wrist/T04-rules-of-time.md) The document, and the rules of time in Swift | | M |
| [T05](epics/E01-next-class-on-the-wrist/T05-the-watch-app-in-the-build.md) The iPhone app can contain a watch app | | L |
| [T09](epics/E01-next-class-on-the-wrist/T09-the-sender.md) The iPhone can talk to a watch | | M |
| [T03](epics/E01-next-class-on-the-wrist/T03-refresh-in-the-background.md) The iPhone refreshes itself when a class moves | T01, T02 | L |
| [T07](epics/E01-next-class-on-the-wrist/T07-the-day-on-the-watch.md) The watch app shows the day in one scroll | T04, T05 | L |
| [T06](epics/E01-next-class-on-the-wrist/T06-the-iphone-sends.md) The iPhone sends the timetable to the watch | T03, T04, T09 | M |
| [T08](epics/E01-next-class-on-the-wrist/T08-the-watch-face.md) The next class is on the watch face | T04, T05, T07 | L |

**Longest chains:** T01, T03, T06, and T05, T07, T08.

## Parallel work

Five agents at most.

| Shared place | Who changes it |
| --- | --- |
| `mobile/src/features/calendar/data/sync/`, `mobile/src/app/_layout.tsx` | T01, then T03. Cloud sync and repeating events change them too: a small pull request, brought up to date just before its merge |
| `mobile/app.config.ts` and the generated project | T01, T05 and T09, one merge at a time |
| `mobile/watch/core` | T04. T07 and T08 add to it only what their screen needs, with its example |
| The subscription and the refresh request, `openapi/` | T02 only |
| Schema of the server | T02 only, one column |

**A native change starts a preview build** when it merges. T01 and T09 are the ones that change the native side of a build without a watch. Each merges when it is ready. The preview build of T01 is green before T03 merges, and the one of T09 before T06 merges. T05 must not start one, except for the small pull request named in its scope.

**The server goes first.** T02 is deployed to preprod and to production, with its setting off, before T03 merges. A server without T02 answers 400 to a phone that sends the new fields.

**A merge stops** when a build with the switch off contains a trace of the watch app, a message to an installed app changes, a refresh from a screen writes something else than before, or the last preview build failed.

## After delivery

In this order. The first item can be done at any moment.

- [x] The owner registers two identifiers in the Apple developer account, `<bundle id>.watchkitapp` and `<bundle id>.watchkitapp.widget`, both with the App Group
  `group.<bundle id>`, where `<bundle id>` is the one of the iPhone app. Then the signing profiles of the four parts are made with the `sync_signing` lane, from the branch of the pull request below, because the lane reads its list of `extensions`. No CI job may write profiles, so this runs with the signing secrets of the owner. *Done on 2026-12-30. The profiles end on 2027-12-10.*
- [x] One pull request turns the preview channel on, in `mobile/watch/channels.json` and in the `extensions` of `mobile/mobile-release.config.json`. It merges alone, once the profiles exist. A release run builds only what is on `main`, and the automatic build sends its file without keeping it. So `MOBILE_OTA_AUTO_PREVIEW` is off for the time of the merge, then `mobile-release.yaml` is started by hand on `main` with `submit` off. That file is the first signed one: the script of T05 reads the four parts, their profiles and their App Groups. The same file is then sent with `artifact_run_id`, it arrives in TestFlight, and the variable goes back on. If one of the two fails, the pull request is reverted the same day, because every later preview build would fail too. *Done on 2026-12-30: #1167, and the signed file of 4.0.0 (171) was complete, then uploaded to TestFlight.*
- [ ] On preprod, the setting of T02 and `SYNC_CALENDARS_CRON` are turned on, before the trial. Its first wave is measured: calendars read, time, load on the schools, messages sent.
- [ ] **The trial,** on the owner's iPhone and watch, with the recorder: ten changes over at least two days with the app suspended or stopped by iOS, some with the app closed by hand, the time the face takes to follow a change made on the iPhone, the ten seconds of P03, which the simulators did not settle, one reminder of today seen on the watch, a press on the notification of a change after iOS stopped the app, the watch restarted with the iPhone off, the 24-hour clock of the iPhone on the watch, a real day of classes, the stack of
  widgets, and the owner's own look. The ten changes are made by an agent in a calendar file at a public address, imported on preprod. Nine of ten within 15 minutes, or the rule of [product.md](product.md#risks-and-kill-criteria) applies.
- [ ] In production, the setting of T02 is turned on, then the scheduled refresh. It sends more notifications to every student and was held off on purpose, so **the owner is asked once**, with the numbers of preprod and the number of calendars that production would read, counted by one query. The signing does not wait for this question. Without the scheduled refresh, the watch app stays off in the stores.
- [ ] One pull request turns the production channel on. The store page gets its watch pictures, and the review notes say how to see the app.
- [ ] Two months after that release, read the messages that name the watch.

## Approval

- Roadmap, E01 and T01 to T09: approved by advisor (Claude Opus 5.6 xhigh, task watch-gate-roadmap-r1, round 1),
  2026-12-26; verdict `approve_with_edits`, all edits applied; mandate: "auto until the end"; evidence: body sha256 `dcaed87fe1e9`
