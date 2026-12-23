---
kind: ticket
id: T19
epic: E03
status: planned
traces-to: [P01, P02, D01, D02, D03, D09, D11]
depends-on: [T04]
size: L
confidence: medium
---

# T19: [timecalendar] Devices always agree, proven by thousands of random scripts

## Outcome

The sync client that both apps will ship, run in a simulator with several devices, ends every script with identical devices and no typed text lost outside the accepted cases.

## Scope

- In `client-core/`: the one function that writes synced data, the queue, what to send, how to apply an answer, waiting times after a failure. Comparing two sets of data belongs to T42.
- A request stays a little under 1 MB. After a failure or a common hour, devices wait a random delay, so that they do not all return at once (case 77 of [edge-cases.md](../../edge-cases.md)).
- A storage interface, with one adapter in memory. A model of the server for tests, with the rule of [D02](../../decisions/D02-conflict-rules.md) and one request that sends and downloads.
- Edits in a chain: a new edit lists every id it replaces, directly or not, and an accepted edit gives its version to those still waiting on the same field.
- Two parts that have no prototype, first: one request that sends and downloads, and the discarded text sent with the deletion to every device.
- Each request names its account.
- The simulator: edits, lost and late answers, kills, restore of a phone, copied phones, updates and returns, wrong clocks, two accounts with the same ids. T42 adds the restore of the server.
- Kinds and fields from a newer version are stored as they came, never shown, never sent back changed, never erased.
- The 79 hand-written scripts of the research and its 20 scripts on deletions as permanent tests, and its 54 planted bugs. Each planted bug must be found: random scripts alone missed 25 of them. Those about restores of the server, joining and merged calendars are listed by name in the pull request and left to T42.
- 2 minutes on a pull request. A long run every night, which opens an issue with the script when it fails.

**Depends on:** it lives in the package of T04.

## Definition of done

- No planted bug survives, apart from those listed for T42.
- Two new hand-written scripts pass: an edit made during a download in several pages with the clock moved back, and one deleted event restored on two devices, which gives one event.
- 100,000 random scripts pass without a case outside the list in [D02](../../decisions/D02-conflict-rules.md).

## Acceptance and verification

- The output of the long run and of the planted bugs, in the pull request.
- A failing seed can be replayed with one command.

## Product QA

QA: none. No app uses the code yet, and the tests are the outcome. Product QA of sync belongs to T27.

## Likely work sites and reading

- [X01](../../research/X01-protocol-spike.md) and [X06](../../research/X06-disputed-rules.md), with their code
- [R06](../../research/R06-edge-cases.md) section 5

## Size and confidence drivers

Working prototypes exist for the client, the scripts and the planted bugs. They were never type-checked and must be rewritten, not copied.
