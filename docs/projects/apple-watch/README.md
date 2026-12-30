---
kind: project
id: apple-watch
profile: full
status: shipped
decision: go
autonomy: end
---

# TimeCalendar on Apple Watch

## Intent

A student who goes from room to room raises their wrist and reads which class is next, in which room and at what time. They see the same
timetable as on their iPhone, without taking it out.

## State

- Product: `approved`, decision `go` ([product.md](product.md))
- Technical design: `approved`, with [D01](decisions/D01-the-iphone-prepares.md), [D02](decisions/D02-the-push-wakes-the-app.md) and [D03](decisions/D03-our-own-plugin.md) ([design.md](design.md))
- Roadmap: `approved` ([roadmap.md](roadmap.md))
- Readiness: `shipped`. The nine tickets are on `main` and verified on simulators. **No student has it yet:** the watch app is in the preview channel since 2026-12-30, off in production, and the trial on real devices has not happened

The facts behind the plan are in [R01](research/R01-starting-point.md). What the start without a window does in the
simulator, and what the trial must measure, is in [R02](research/R02-start-without-a-window.md).

## Delivery

- Run: `watch-e01`, generation 1, on T3 Code (chosen because no backend was named), mandate `end`. **Finished on 2026-12-28**
- The nine tickets are merged ([receipt](delivery/receipt.md)): T01 (#1049), T02 (#1024), T03 (#1023, #1054), T04 (#1029), T05 (#1030, #1051), T06 (#1070, #1076), T07 (#1053, #1080, #1083), T08 (#1058), T09 (#1028)
- Integrated QA passed on 2026-12-28 on `4df993899` ([result](epics/E01-next-class-on-the-wrist/README.md#result))
- Last verified commit of `main`: `1a03882b3`
- In production: the server part, with its setting off
- Before each merge that changes the native version: no production candidate of 4.0.0 is waiting for its rollout
- Next: [After delivery](roadmap.md#after-delivery). It starts with the two identifiers, which only the owner can register

## Approval log

- Mandate: "auto until the end", human (owner), 2026-12-26; planning thread; stage `end`; no backend named
- Direction, recorded before the mandate: build it now, reading only, a list with no grid, the name before the room, no count of requests first:
  human (owner), 2026-12-26; planning thread
- Product: approved by advisor (Claude Opus 5.6 xhigh, task watch-gate-product-r1, round 1),
  2026-12-26; verdict `approve_with_edits`, all edits applied; mandate: "auto until the end"; evidence: body sha256 `d11398c4da06`
- Design: approved by advisor (Claude Opus 5.6 xhigh, task watch-gate-design-r1, round 1),
  2026-12-26; verdict `approve_with_edits`, all edits applied; mandate: "auto until the end"; evidence: body sha256 `f9a5567d1506`
- D01: approved by advisor (Claude Opus 5.6 xhigh, task watch-gate-design-r1, round 1),
  2026-12-26; verdict `approve`; mandate: "auto until the end"; evidence: body sha256 `48eb79e69a82`
- D02: approved by advisor (Claude Opus 5.6 xhigh, task watch-gate-design-r1, round 1),
  2026-12-26; verdict `approve_with_edits`, all edits applied; mandate: "auto until the end"; evidence: body sha256 `d09243985bbd`
- D03: approved by advisor (Claude Opus 5.6 xhigh, task watch-gate-design-r1, round 1),
  2026-12-26; verdict `approve`; mandate: "auto until the end"; evidence: body sha256 `52e5e442c0cf`
- Product, amendment (once a day, a silent message refreshes the iPhone): approved by advisor (Claude Opus 5.6 xhigh, task watch-gate-design-r1, round 1),
  2026-12-26; verdict `approve_with_edits`, all edits applied; mandate: "auto until the end"; evidence: body sha256 `a278486589ac`
- Design, amendment (server setting off by default, the version of Android changes too, the first signed file is a preview build): approved by advisor (Claude Opus 5.6 xhigh, task watch-gate-roadmap-r1, round 1),
  2026-12-26; verdict `approve_with_edits`, all edits applied; mandate: "auto until the end"; evidence: body sha256 `89ad370562a3`
- Roadmap, E01 and T01 to T09: approved by advisor (Claude Opus 5.6 xhigh, task watch-gate-roadmap-r1, round 1),
  2026-12-26; verdict `approve_with_edits`, all edits applied; mandate: "auto until the end"; evidence: body sha256 `dcaed87fe1e9`
