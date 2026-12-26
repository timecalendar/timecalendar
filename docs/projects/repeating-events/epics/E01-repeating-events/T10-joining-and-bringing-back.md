---
kind: ticket
id: T10
epic: E01
status: planned
traces-to: [P04, D02, D04]
depends-on: [T01, T04, T07]
size: M
confidence: medium
---

# T10: Joining and bringing back keep a series whole

## Outcome

A student who signs in with series already on the device, or asks us to bring one back, finds it whole.

## Scope

- A series that comes back is written with `partOf`, the family and the day it had.
- Joining: families first, then later series and changed dates inside them, the names that follow, the marks written again, the counts. The question of joining does not open for a mark set to visible or for a mark alone.
- The account screens show a rule in words: differences, texts offered back, items not sent.
- Support: looking up, copying the data and bringing back an event include its changed dates and marks. The operator names the changed dates to bring back.

**Two pull requests:** the rules of joining and coming back, the server and the support tools, after T01. Then the words in the account screens and the QA, after T04 and T07.

**One more part, only if 4.0.0 leaves without series** ([D04](../../decisions/D04-merged-hidden.md)), in a third pull request:

- The format of the request reaches the deletion on the server. A series deleted with format 1, or by a deletion that had seen nothing, keeps its content and that of its tasks for 30 days.
- The update of the phone marks the deletions still waiting as having seen nothing.
- After a deletion undone on 4.0.0, the account does not offer the old series next to the one that came back, so the student does not get it twice. One script of the simulator.
- Each row of the table of D04 is a script of the simulator, with the frozen device of 4.0.0.

## Definition of done

- Each sentence on joining and on coming back of [design.md](../../design.md#data-and-contracts) has an example.

## Acceptance and verification

- A series cut in two whose first part is deleted, brought back, deleted and brought back again: the hidden dates stay hidden each time, and the later part does not move.
- Joining: a weekly and a monthly event with the same title and first date stay two events. Two equal series with two different notes on one date keep both notes.
- A weekly event on the device and a changed date of the account with the same title, hours and place stay two events, and the first series of the account keeps all its dates.
- A backup restored on the server, then an updated device: the rule is back.
- In the last part only: a deletion made without a network on 4.0.0, then the update, then the network, is offered back with its tasks. An app of 4.0.0 joins an account that holds a series, and the rule stays.

## Product QA

QA: required. On the local environment, a phone and a browser with a cut series and a changed date each join the same account: nothing twice, nothing lost.

## Likely work sites and reading

- `client-core/src/sync/engine/offers.ts`, `comparison/{events,values,contents,deletions}.ts`, `test/sync/simulator/`
- `server/src/modules/sync/engine/{change-applier,read-request}.ts`, `server/src/modules/support/{bring-back,data-copy}.ts`
- [D02 of Cloud sync](../../../cloud-sync/decisions/D02-conflict-rules.md), [D04 of Cloud sync](../../../cloud-sync/decisions/D04-joining-and-leaving.md)

## Size and confidence drivers

The code is small and its cases are many. The simulator finds the ones nobody thought of.
