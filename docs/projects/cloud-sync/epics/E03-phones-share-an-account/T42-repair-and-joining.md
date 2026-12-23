---
kind: ticket
id: T42
epic: E03
status: planned
traces-to: [P01, P02, D02, D04, D05, D11]
depends-on: [T19]
size: L
confidence: medium
---

# T42: [timecalendar] A device repairs the server after a restore, and two sets of data join

## Outcome

In the simulator, devices give back to a restored server everything they still hold, and two full sets of data become one without losing a typed text.

## Scope

- In `client-core/`: one comparison between the data of a device and a full download. It serves the first sign-in, an app update, a restore, and a count that differs.
- Repair field by field after one or several restores, with the common point of [D11](../../decisions/D11-restore-pause-versions.md).
- The joining rules of [D04](../../decisions/D04-joining-and-leaving.md): same id, equal personal events, tasks kept after those of the account, the account's value kept, empty fields filled, and the list of differences.
- What the device holds that the account lacks, as names and counts, for the sheet of T28.
- The memory of merged calendars ([D05](../../decisions/D05-calendars.md)).
- The simulator learns the restore of the server, several restores, and joining.
- The hand-written scripts and planted bugs that T19 left for this ticket.

**Depends on:** it extends the client, the server model and the simulator of T19.

## Definition of done

- The 54 planted bugs of the research are all found by T19 and this ticket together.
- Seven new hand-written scripts pass:
  - a note still held by one phone is kept after a restore, although another phone changed the same event;
  - one phone that missed two restores;
  - an edit accepted after the backup, then changed again by its author;
  - a merged calendar removed, then asked for again;
  - a device that joined after a first restore, then a second restore from an older backup;
  - an account joined with different notes on both sides;
  - an edit waiting on a device during a restore.
- 100,000 random scripts with restores and joining pass without a case outside the list in [D02](../../decisions/D02-conflict-rules.md).

## Acceptance and verification

- The output of the long run and of the planted bugs, in the pull request.
- A table of cases for joining: cases 1 to 15 of [edge-cases.md](../../edge-cases.md) that need no screen.

## Product QA

QA: none. No app uses the code yet. Product QA of joining belongs to T28, and of a restore to T40.

## Likely work sites and reading

- `client-core/`, [X06](../../research/X06-disputed-rules.md) with its code
- [A04](../../research/A04-attack-independent.md) attacks 1 and 5, [V02](../../research/V02-design-review-gpt.md) finding 1

## Size and confidence drivers

The repair with a list of restores and the memory of merged calendars have no prototype. They are written first.
