---
kind: ticket
id: T20
epic: E03
status: planned
traces-to: [P01, P02, P06, P09, D01, D02, D11]
depends-on: [T50, T51]
size: L
confidence: medium
---

# T20: [timecalendar] The server keeps a student's records and returns what changed

## Outcome

`POST /v1/sync` accepts edits on subjects, marks, personal events and tasks, answers with what changed, and gives the same result when a request is repeated.

## Scope

- The eight steps of the transaction and the answers described in [design.md](../../design.md), with one definition per kind: fields, limits, checks. The kind `calendar` is written by T21 in its own file.
- Another epoch, or a position ahead of the counter, answers before anything is applied, also when the device has nothing to send. The answer carries the list of restores.
- For each field, its version and the time it was typed. A marker for a deleted id, even one never seen. The list of restores on the first page of a full download, the number of live records on the last one.
- Records and position are read while the account row is locked, in `READ COMMITTED`. With `REPEATABLE READ`, Postgres refuses the second of two devices that wait for the same row.
- With each change id, its result and what it really wrote: `kind`, `record` and the version of each field ([D02](../../decisions/D02-conflict-rules.md)).
- Own validation, a body of 1 MB on this route only (the server accepts 100 kB by default), 60 requests a minute per account.
- Text cleaning, limits on records and stored size. A refused field never stops the others. A full account refuses new items and still accepts edits and deletions (case 75 of [edge-cases.md](../../edge-cases.md)).
- Daily job: blank the text of items deleted 30 days ago, forget accepted changes after 180 days.
- Each accepted sync, even an empty one, moves the date of last use of the account, at most once a day. It takes no lock on the account when there is nothing else to write.
- Metrics and one log line per request, without content. The test with marked text covers logs, traces, queues and error reports.

**Depends on:** the format and the examples of T50, the tables and the route of T51. It uses the test tokens of T51 until T16 is merged.

## Definition of done

- The example messages of T50 give the written answers.
- A test compares the limits of the server with those of `client-core/`.

## Acceptance and verification

- Two connections at the same moment, a sync during a deletion, a restore between two requests, the session of another person, the date of last use after an empty sync, a body cut in the middle, characters Postgres refuses, each limit reached.

## Product QA

QA: deferred-to-epic E03. Switched off, and no client calls it yet.

## Likely work sites and reading

- `server/src/modules/sync/`, `server/src/config/configure-main-app.ts:24`
- [C01](../../research/C01-design-smallest.md) section 4, [X01](../../research/X01-protocol-spike.md) recommended protocol

## Size and confidence drivers

The protocol ran on real Postgres in a prototype. The proof by random scripts and the load are in T54.
