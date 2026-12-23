---
kind: ticket
id: T20
epic: E03
status: planned
traces-to: [P01, P02, P06, P09, D01, D02, D11]
depends-on: [T16, T17, T18, T19, T42]
size: L
confidence: medium
---

# T20: [timecalendar] The server keeps a student's records and returns what changed

## Outcome

`POST /v1/sync` accepts edits on subjects, marks, personal events and tasks, answers with what changed, and gives the same result when a request is repeated.

## Scope

- Tables, the eight steps of the transaction and the answers described in [design.md](../../design.md), with one definition per kind: fields, limits, checks.
- Another epoch, or a position ahead of the counter, answers before anything is applied, also when the device has nothing to send. The answer carries the list of restores.
- For each field, its version and the time it was typed. A marker for a deleted id, even one never seen. The list of restores on the first page of a full download, the number of live records on the last one.
- Records and position are read while the account row is locked, in `READ COMMITTED`. With `REPEATABLE READ`, Postgres refuses the second of two devices that wait for the same row.
- Own validation, a body of 1 MB on this route only (the server accepts 100 kB by default), 60 requests a minute per account.
- Text cleaning, limits on records and stored size. A refused field never stops the others. A full account refuses new items and still accepts edits and deletions (case 75 of [edge-cases.md](../../edge-cases.md)).
- Daily job: blank the text of items deleted 30 days ago, forget accepted changes after 180 days.
- Metrics and one log line per request, without content. The test with marked text covers logs, traces, queues and error reports.
- The nightly simulator runs against this server on Postgres.

**Depends on:** it needs an account (T16), its deletion (T17), the switches (T18), and the simulator that proves it, restores included (T19, T42).

## Definition of done

- The simulator gives the same results with the real server as with the model.

## Acceptance and verification

- Two connections at the same moment, a sync during a deletion, a restore between two requests, the session of another person, a body cut in the middle, characters Postgres refuses, each limit reached.
- The load scenario: 60 requests a second for 10 minutes, then 1,000 devices returning at once: 95% under 500 ms, imports not slower.
- The server image built before this ticket runs on the migrated database, and its anonymous routes answer.

## Product QA

QA: deferred-to-epic E03. Switched off, and no client calls it yet.

## Likely work sites and reading

- `server/src/modules/sync/`, `server/src/config/configure-main-app.ts:24`
- `server/src/scripts/perf/load-test.ts:744`
- [C01](../../research/C01-design-smallest.md) section 4, [X01](../../research/X01-protocol-spike.md) recommended protocol

## Size and confidence drivers

The protocol ran on real Postgres in a prototype. The size limits and the load were never measured.
