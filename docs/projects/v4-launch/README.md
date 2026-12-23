---
kind: project
id: v4-launch
profile: tech
status: implementable
decision: go
autonomy: off
---

# Before version 4

## Intent

Version 4 goes to the stores with the parts that are hard to add later, and on a server that does what its store
pages promise. Everything that can wait for the launch is in [Cloud sync](../cloud-sync/README.md).

## State

- Product: `approved`, decision `go`
- Technical design: `approved`
- Roadmap: `approved`, 2 epics and 4 tickets
- Readiness: `implementable`. There is no setup to do first

## What goes before the launch, and what goes after

A piece of work goes before the launch for one of two reasons: installed phones will keep it for years, or the launch
would be unsafe or untrue without it.

| Work | When | Why |
| --- | --- | --- |
| Each request names the app and its version ([T01](epics/E01-ready-for-accounts/T01-client-version.md)) | **Before** | Phones that stop updating without it can never be counted |
| Secure storage and the sign-in address ([T02](epics/E01-ready-for-accounts/T02-native-parts.md)) | **Before** | Native parts need a store build, and v4.0 is one |
| An imported link cannot reach our own network ([T03](epics/E02-safe-launch/T03-safe-import.md)) | Before, does not block | The hole is open today. It leaves with the same server promotion |
| The nightly phone tests pass ([T04](epics/E02-safe-launch/T04-device-tests-green.md)) | Before, does not block | They cover import and personal events, on the app about to ship |
| Everything else: a calendar removed on one device stays on the others, tasks that follow their class, website parity, accounts, sync | After | [Cloud sync](../cloud-sync/roadmap.md). Part of it moves student data, which v4.0 must not risk |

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

## Residual risks and caveats

- T04 has low confidence. The tests have been red since 2026-11-17, and one probable cause is known, for Android only.
- The number of production calendars that nobody opened for a year is unknown. The owner counts them before the server
  promotion, because the first run of the daily cleaning job deletes them.
- The native parts were checked on the generated configuration, not on a built app.
