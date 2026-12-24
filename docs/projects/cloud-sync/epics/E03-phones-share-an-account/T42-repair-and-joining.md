---
kind: ticket
id: T42
epic: E03
status: planned
traces-to: [P01, P02, D02, D04, D05, D11]
depends-on: [T50]
size: L
confidence: medium
---

# T42: [timecalendar] One comparison repairs a restored server and joins two sets of data

## Outcome

Given the data of a device and a full download, one function says what to send, what to keep and what to ask, so that a
restored server gets back everything a device still holds, and two full sets of data become one without losing a typed text.

## Scope

- In `client-core/`: one comparison between the data of a device and a full download, without storage or network. It serves the first sign-in, an app update, a restore, and a count that differs.
- Repair field by field after one or several restores, with the common point of [D11](../../decisions/D11-restore-pause-versions.md).
- The joining rules of [D04](../../decisions/D04-joining-and-leaving.md): same id, equal personal events, tasks kept after those of the account, the account's value kept, empty fields filled, and the list of differences.
- What the device holds that the account lacks, as names and counts, for the joining sheets.
- The memory of merged calendars ([D05](../../decisions/D05-calendars.md)).

**Depends on:** the types of T50. It is written beside T19 and connected to its simulator in T54.

## Definition of done

- Each rule of joining and of repair has its table of cases.
- Applying the result twice changes nothing the second time.

## Acceptance and verification

- The cases 1 to 15 of [edge-cases.md](../../edge-cases.md) that need no screen.
- As tables of cases: a note still held by one phone is kept after a restore although another phone changed the same event;
  one phone that missed two restores; an edit accepted after the backup, then changed again by its author; a merged calendar
  removed, then asked for again; a device that joined after a first restore, then a second restore from an older backup; an account
  joined with different notes on both sides; an edit waiting on a device during a restore.
- Random pairs of data sets: nothing typed disappears without being in the list of differences.

## Product QA

QA: none. No app uses the code yet.

## Likely work sites and reading

- `client-core/`, [X06](../../research/X06-disputed-rules.md) with its code
- [A04](../../research/A04-attack-independent.md) attacks 1 and 5, [V02](../../research/V02-design-review-gpt.md) finding 1

## Size and confidence drivers

The repair with a list of restores and the memory of merged calendars have no prototype. They are written first.
