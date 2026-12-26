---
kind: decision
id: D01
status: approved
traces-to: [P01, P02, P03, P04]
---

# D01: The iPhone prepares, the watch draws

## Context and evidence

The rules of the timetable (hidden classes, names, colours, exams, tasks) live in TypeScript and SQLite on the iPhone, and in `client-core`. watchOS has no JavaScript engine
for apps. The iPhone widgets already work from a ready-made summary. That summary stops at 16 events and 7 days, less than a week for many students.

## Choice

The React Native app builds a document of 14 days with every rule applied, and sends it whole through WatchConnectivity, with a revision that only grows. The watch keeps the newest one and applies only
the rules of time: what is over, what is next, which day. It is a document of its own, built from the same choice of events as the widget summary.

## Options considered

- **The watch asks our server.** It would work without the iPhone for longer than 14 days. It needs the rules a second time in Swift, the choices of the student that
  live only on the iPhone, and the calendar token on the watch.
- **A whole document, and a small one of 48 hours for the fast way.** The first draft of this design. Two documents must be merged, and a class that moves out of the 48 hours stays in both. A whole
  timetable is small enough for the fast way.
- **One larger summary for the widgets and the watch.** One format fewer. Every widget would load 14 days, in a process where iOS limits memory, and each change for the watch would touch Android too.
- **A React Native port for watchOS.** None is maintained for this version of React Native.

## Tradeoffs and consequences

- A change of rule reaches the watch by an update over the air, with no release. A new version of the document needs a reader on the watch first.
- A student whose iPhone app is not opened and never refreshes for 14 days ends with a watch that says to open it.
- P04 holds for 14 days, not forever, and for about a thousand events.

## Approval

- D01: approved by advisor (Claude Opus 5.6 xhigh, task watch-gate-design-r1, round 1),
  2026-12-26; verdict `approve`; mandate: "auto until the end"; evidence: body sha256 `48eb79e69a82`
