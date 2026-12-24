---
kind: project
id: v4-launch
profile: tech
status: implementable
decision: go
autonomy: end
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
- Readiness: `implementable`. There is no setup to do first

## Delivery status

- Run: `v4-launch-1`, generation 1, on T3 Code. Mandate: `auto until the end` (see the approval log)
- Phase: delivery. Plan revision: `9aeadaf5`
- E01: T01 (#718) and T02 (#720) are merged. The integrated QA waits for the repair of the links that open a stopped
  Android app, in progress in a pull request of its own
- E02: T03 is merged (#719) and passes its QA on preprod. Its import step on
  iPhone runs together with T04, which is in progress
- Repairs outside the four tickets, needed to merge or to pass the QA, all merged: the dependency audit (#717), an
  unstable calendar test (#721), the import of a link without a school on the website (#722, passes on preprod), the
  Android widget that stayed on its loading icon in release builds (#723)
- Blockers: none
- Last verified commit of `main`: `de01c2ed`
- T05 of Cloud sync: in progress, the website first, then the phone
- Order of the last merges: T05 and the link repair first, then T04, so that its three runs cover the final phone app
- Next action: review those three when they arrive, then run the integrated QA of both epics, T05 included
- Asked to the owner: one look at the preprod metrics of T01, when they want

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

## Residual risks and caveats

- T04 has low confidence. The tests have been red since 2026-11-17. The three journeys pass on Android since #724, which
  is in review. The iPhone runs often wait for a free machine and are cancelled before they start.
- The daily cleaning job deletes the production calendars that nobody opened for a year. It works oldest first with a
  nightly maximum. The owner has seen the count.
- The native parts were checked in release builds on an Android emulator. On iPhone, only the generated configuration was
  checked: the check of the v4 candidate covers a real one.
