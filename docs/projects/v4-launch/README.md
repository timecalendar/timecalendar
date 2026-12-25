---
kind: project
id: v4-launch
profile: tech
status: shipped
decision: go
autonomy: off
---

# Before version 4

## Intent

Version 4 goes to the stores with the parts that are hard to add later, and on a server that does what its store
pages promise. 4.0.0 also contains [Cloud sync](../cloud-sync/README.md), which is a project of its own: the candidate is built when
both are ready.

## State

- Product: `approved`, decision `go`
- Technical design: `approved`
- Roadmap: `approved`, 2 epics and 4 tickets. One ticket of Cloud sync, T05, is delivered with them
- Readiness: `shipped`. The four tickets, and T05 of Cloud sync, are on `main` and verified

## Delivery status

- Run: `v4-launch-1`, generation 1, on T3 Code. Mandate: `auto until the end` (see the approval log). **Finished on
  2026-12-25**
- E01: T01 (#718) and T02 (#720) are merged. Integrated QA passed on 2026-12-24, on an Android emulator
  and the website, with a local server ([result](epics/E01-ready-for-accounts/README.md#integrated-qa))
- E02: T03 (#719) and T04 (#724) are merged. Integrated QA passed on 2026-12-25
  ([result](epics/E02-safe-launch/README.md#integrated-qa))
- T05 of Cloud sync: merged, the website with #729 and the phone with #730
- Repairs outside the tickets, needed to merge, to pass the QA or asked by the owner, all merged: the dependency audit
  (#717), an unstable calendar test (#721), the import of a link without a school on the website (#722), the Android
  widget that stayed on its loading icon in release builds (#723), links lost when Android had stopped the app (#731), the
  start of the Android app that could freeze (#736), its slow start (#843), and the Java of the iPhone journeys (#855)
- Last verified commit of `main`: `11677ad56`
- Left to the owner, in the thread that prepares sign-in: one look at the preprod metrics of T01
- Left for the check of the 4.0.0 candidate: an iPhone, a real Android phone, and a push to a stopped app

## What goes where

A piece of work is in this project for one of two reasons: installed phones will keep it for years, or the launch
would be unsafe or untrue without it.

| Work | When | Why |
| --- | --- | --- |
| Each request names the app and its version ([T01](epics/E01-ready-for-accounts/T01-client-version.md)) | **Before** | Phones that stop updating without it can never be counted |
| Secure storage and the sign-in address ([T02](epics/E01-ready-for-accounts/T02-native-parts.md)) | **Before** | Native parts need a store build, and v4.0 is one |
| An imported link cannot reach our own network ([T03](epics/E02-safe-launch/T03-safe-import.md)) | Before, does not block | The hole is open today. It leaves with the same server promotion |
| The nightly phone tests pass ([T04](epics/E02-safe-launch/T04-device-tests-green.md)) | Before, does not block | They cover import and personal events, on the app about to ship |
| Opening the app again shows an up-to-date timetable ([T05 of Cloud sync](../cloud-sync/epics/E01-reliable-calendar/T05-fresh-timetable.md)) | **Before** | The owner wants it in 4.0.0. Today, after one success, a return to the app never refreshes. It moves no student data |
| Everything else: a calendar removed on one device stays on the others, tasks that follow their class, website parity, accounts, sync | **Before**, in [Cloud sync](../cloud-sync/roadmap.md) | The owner wants sync built before 4.0.0, which is not urgent. Students of the Flutter app then move their data once |

The launch itself (screenshots, store pages, candidate, staged release) stays described in
[mobile/RELEASES.md](../../../mobile/RELEASES.md), section "v4 cutover".

## Approval log

- The three additions to v4.0 (version header, secure storage, sign-in address), and a project of their own for the work
  before the launch: approved by human (owner), 2026-12-23; T3 Code thread "Local vs. Cloud Sync": "yes it can carry
  three small additions, can you create a dedicated project planning for that so we separate what's done before the v4
  launch and after it"
- Product: approved by human (owner), 2026-12-23;
  T3 Code thread "Local vs. Cloud Sync": "approve"; evidence `product.md` body sha256
  `65811f149723`
- Design: approved by human (owner), 2026-12-23;
  T3 Code thread "Local vs. Cloud Sync": "approve"; evidence `design.md` body sha256
  `f0b96b5b9ebd`
- Roadmap, with 2 epics and 5 tickets: approved by human (owner), 2026-12-23;
  T3 Code thread "Local vs. Cloud Sync": "approve"; evidence `roadmap.md` body sha256
  `27a77ad73960`,
  files of `epics/` in order of path sha256 `f378c55a8db2`
- Product, design and roadmap, amendment (the ticket about removing a calendar belongs to Cloud sync, which leaves 2 epics
  and 4 tickets): approved by human (owner), 2026-12-23; T3 Code thread "Local vs. Cloud Sync": "Can I move this ticket to the cloud sync project?" "yes."
- Mandate for delivery: `auto until the end`, on T3 Code, given by human (owner), 2026-12-23; T3 Code thread "Local vs.
  Cloud Sync": "ok you remember the 4 tickets? can you dispatch them in a new orchestrator thread opus 5.6 high that will
  dispatch itself sub agents to dispatch the tickets? auto until the end"
- Delivery blocker, the dependency audit on `main`: approve_with_edits by advisor (Claude Opus 5.6 xhigh, task
  `v4-launch-1-advisor-domutils-1`, round 1), 2026-12-23; mandate: "auto until the end"; evidence `9aeadaf5`. Remove the
  unused `domutils` from the path of the Storybook test runner, in a pull request of its own, merged before T01 and T02. If
  the Storybook tests fail with it, ignore this one advisory
- Delivery blocker, the Android widget in release builds: approve_with_edits by advisor (Claude Opus 5.6 xhigh, task
  `v4-launch-1-advisor-widget-1`, round 1), 2026-12-23; mandate: "auto until the end"; evidence `4b1a756b`. The mandate
  covers it as repair work, because the approved QA of E01 and T02 opens the app from a widget. One keep rule in the widget
  module, its test and one line in the release checklist, in a pull request of its own, merged before T02. Not covered: an
  upgrade of WorkManager, a global change of the code shrinker, other widget work
- Delivery repair, a link imported on the website without a school is always refused: approve_with_edits by advisor (Claude
  Opus 5.6 xhigh, task `v4-launch-1-advisor-webimport-1`, round 1), 2026-12-23; mandate: "auto until the end"; evidence
  `4b1a756b`. Covered as repair work, because the approved QA of E01 and E02 imports links on the website. The website sends
  an empty school name, in a pull request of its own. Not covered: asking for a school name, changing what the server
  accepts, a new design of the dialog. It must not hold the launch
- Delivery blocker, a calendar test that fails at random on `main`: approve by the same advisor task, 2026-12-23. #721
  changes the test only
- Delivery repair, a link that opens the Android app is lost when Android has stopped the app: approve_with_edits by advisor
  (Claude Opus 5.6 xhigh, task `v4-launch-1-advisor-links-1`, round 1), 2026-12-23; mandate: "auto until the end"; evidence
  `e9930289`. Covered as repair work, because the approved QA of E01 opens the app from a widget and a notification, and
  because sign-in will come back to the app by such a link. Our own launch plugin keeps the new link, in a pull request of
  its own, after T02. Not covered: patches of dependencies, manifest changes, iOS. After two failed rounds, E01 closes with
  this fault named, and the owner is told
- Reading the preprod metrics: approve_with_edits by the same advisor task, 2026-12-23. They are in the production cluster,
  which the mandate does not cover. The export is proven on a local server, and the owner is asked to look at preprod
- T05 of Cloud sync ships in 4.0.0: approved by human (owner), 2026-12-23; T3 Code thread "Local vs. Cloud Sync": "yes add
  T05 to 4.0.0", the answer to the proposal to take only that ticket of the epic. The agent of that thread passed it to
  this run, to deliver it under the mandate for delivery above. It must be merged before the 4.0.0 candidate is tagged. No
  other ticket of that epic is authorised for the phone in this run
- Product, design and roadmap, amendment (4.0.0 contains Cloud sync and waits for it): approved by advisor (Claude Opus 5.6 xhigh,
  task cloud-sync-gate-parallel-roadmap-r1, round 1),
  2026-12-24, verdict `approve_with_edits`,
  required edits applied; mandate: "auto until the end", given with "just rework on the roadmap before"; evidence #737 at `06ecb932`,
  the edits in the commits after it
- Delivery blocker, the Android app that can freeze at start: approve_with_edits by advisor (Claude Opus 5.6 xhigh, task
  `v4-launch-1-advisor-freeze-1`, round 1), 2026-12-24; mandate: "auto until the end". The memory error sampler of Android
  is switched off in every variant (`gwpAsanMode="never"`), in a pull request of its own (#736). The price: Android no longer
  samples memory errors of the app for us
- Delivery repair, the slow start of the Android app (#843): approved by human (owner), 2026-12-24, "yes fox auto until end",
  passed on by the agent of the planning thread
- Delivery blocker, a text typed by the iPhone journeys that arrives damaged: approve_with_edits by advisor (Claude Opus 5.6
  xhigh, task `v4-launch-1-T04-typing-advisor-1`, round 1), 2026-12-24; mandate: "auto until the end". One helper types,
  checks the exact text and types again at most twice. The job logs `RETYPE` when the helper types again, and a text that
  stays wrong fails the journey. The app is not changed
- Delivery blocker, the server that gives Java to the iPhone journeys is closed after a security incident: decided by the
  agent of the planning thread, which the owner asked to decide small repairs, 2026-12-25. The iPhone journeys use the Java of
  GitHub's image (#855), and #843 is merged before #724

## Residual risks and caveats

- **A text typed by the iPhone journeys arrived damaged twice.** The cause is unknown. The helper repairs the symptom, and
  its repair was proven on Android only: the three counted runs did not need it.
- **The iPhone journeys can still be red without a fault of the app.** The driver of Maestro stops when the keyboard of iOS
  goes away at a bad moment (mobile-dev-inc/Maestro#3538, open). It happened in
  [one run](https://github.com/timecalendar/timecalendar/actions/runs/51686384388). A job can also wait for a Mac until it is
  cancelled.
- **Android no longer samples memory errors** of the app (#736).
- The start times of #843 come from an emulator, not from a real phone.
- The daily cleaning job deletes the production calendars that nobody opened for a year. It works oldest first with a
  nightly maximum. The owner has seen the count.
- The native parts were checked in release builds on an Android emulator. On iPhone, only the generated configuration was
  checked: the check of the v4 candidate covers a real one.
