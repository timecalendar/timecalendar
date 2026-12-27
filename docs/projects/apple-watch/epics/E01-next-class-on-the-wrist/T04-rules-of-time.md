---
kind: ticket
id: T04
epic: E01
status: planned
traces-to: [P01, P02, P04, D01]
depends-on: []
size: M
confidence: high
---

# T04: The document, and the rules of time in Swift

## Outcome

Given a document and an instant, one function says what the face shows, one lists the days, and one lists when the face must change.

## Scope

- The document, version 1: its description, and JSON examples in `mobile/watch/contract/` that TypeScript and Swift both read.
- `mobile/watch/core`, a Swift package with Foundation only: reading, order of two documents, the class of the face, the list of the app with its free periods, the instants, the age of the data.
- The hours, days and sentences of the watch in French and English.
- A CI job on Linux that runs `swift test` when these files change.

## Definition of done

- Each line of the table of moments in [product.md](../../product.md#p01-the-next-class-is-on-the-watch-face) is a JSON example with its expected answer.
- An unknown version, a broken file and an older revision never replace a good document.

## Acceptance and verification

- Examples with both changes of hour, midnight, a zone other than the one of the device, events that overlap, begin together, last five minutes or 24 hours, no room, no name, a room with a comma, a holiday of 10 days, 72 hours without news, and the end of the document.
- For 200 random timetables, the answer changes only at the instants of the list, and never twice at the same one.

## Product QA

QA: deferred-to-epic E01. Nothing uses it yet. J2, J3 and J4 exercise it.

## Likely work sites and reading

- `mobile/modules/schedule-widget/widget-ios/` for the words and the format of hours, `mobile/src/features/widgets/data/snapshot.ts`
- [design.md](../../design.md#the-rules-of-time)

## Size and confidence drivers

Pure logic, tested on Linux. It is the part that sends a student to the right room, so it is reviewed line by line.
