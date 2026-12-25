---
kind: ticket
id: T54
epic: E03
status: planned
traces-to: [P01, P02, P06, P09, D01, D02, D05, D11]
depends-on: [T19, T42, T16, T20, T21]
size: L
confidence: medium
---

# T54: [timecalendar] Joining the engine and the server: the random scripts pass on the real one

## Outcome

The simulator gives the same results with the real server on Postgres as with its model, with calendars, restores of the server and joining included.

## Scope

- The simulator talks to the real server, with real tokens of T16. The comparison of T42 takes its place in the client.
- The simulator learns calendars, the restore of the server, several restores, and joining.
- Every difference between the engine, the comparison, the model and the server is settled by [D02](../../decisions/D02-conflict-rules.md) and [design.md](../../design.md), and corrected where the mistake is.
- The planted bugs that T19 left: restores, joining, merged calendars.
- A long run every night against the real server, which opens an issue with the script when it fails.
- The load scenario: 60 requests a second for 10 minutes, then 1,000 devices over 5 seconds, then 1,000 in the same instant, with imports and timetable refreshes meanwhile.
- The findings of the review of the group.

**Depends on:** its half with the model (restores, joining, planted bugs) starts when T19 and T42 are merged. The half with the
real server follows T16, T20 and T21.

## Definition of done

- The 54 planted bugs of the research are all found.
- 100,000 random scripts with restores and joining pass on the model, and the run of one hour passes on the real server, without a case outside the list in [D02](../../decisions/D02-conflict-rules.md).
- The scripts come from one list, `allCases.ts`. If those of the contract of [repeating events](../../../repeating-events/roadmap.md) are on `main` first, this ticket
  plays them on the real server too: every one written by hand, and at least 1,000 random ones of `--series`. The nightly run draws `--series` as well.

## Acceptance and verification

- The seven cases listed in T42, as whole scripts with several devices.
- Load, with three built servers and 18,000 accounts. 60 requests a second for 10 minutes, then 1,000 devices over 5 seconds: no error, 95% of syncs under 500 ms. Imports are not slower during the 10 minutes: their median is at most 25% above the median measured alone in the same run, with 60 imports or more on each side. During the 5 seconds, 95% of imports and timetable refreshes are under 500 ms. Then 1,000 devices in the same instant, all connections open: no error, and every sync, import and timetable refresh is answered within 10 seconds, because the phone gives up after 15. The script fails when one of these is not met.
- The server image built before T51 runs on the migrated database, and its anonymous routes answer.
- Each account route is called with another person's token: refused.

## Product QA

QA: none. No app uses it yet. Product QA of sync belongs to T55.

## Likely work sites and reading

- `client-core/`, `server/src/modules/sync/`, `server/src/scripts/perf/load-test.ts:744`
- [X01](../../research/X01-protocol-spike.md) section on Postgres

## Size and confidence drivers

The size limits and the load were never measured. This is where two readings of the same rule show.
