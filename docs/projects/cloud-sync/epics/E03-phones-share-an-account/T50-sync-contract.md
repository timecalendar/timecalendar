---
kind: ticket
id: T50
epic: E03
status: planned
traces-to: [P01, P02, D01, D02, D03, D04, D09, D11]
depends-on: [T04]
size: M
confidence: medium
---

# T50: [timecalendar] Everyone builds against one sync contract

## Outcome

The sync engine, the server, the phone and the website can be written at the same time: the types, the example messages and
a stand-in of the sync client are in `client-core/`, and nobody has to wait for the real one.

## Scope

- The six kinds with their record ids, fields and limits, and the request and answer of `POST /v1/sync` with every result
  and error code, exactly as in [design.md](../../design.md).
- Long titles: the design allows 500 characters for a title and 512 bytes for an id, and real school titles reach 1,258
  characters. The contract says which limit applies to the title of the school, what becomes of a subject or a mark whose key would
  be too long, and gives an example of each.
- One file of example messages, `client-core/examples/sync.json`: each kind, each result, several pages, a restore, a
  refused field, a discarded text, a field and a kind from a newer version. The engine (T19) and the server (T20) both
  run it. T51 describes the same format in the OpenAPI document: the second of the two to merge adds the test that compares them.
- The interfaces: what the engine asks of a storage (read the queue and the values, apply one page in one transaction,
  hold a download beside the data, apply the result of a comparison in one transaction), what it asks of the network, and what
  it offers to the apps (start, sync now, state, compare, sign out). When a page deletes an item and throws a text away, the
  storage saves the text to offer back in the same transaction as the deletion.
- Every state a screen can show, as one type: signed out, up to date, edits waiting, paused by us, no network, session
  ended, app too old, items refused, other account, account deleted. With the last sync date and the support code.
- What the joining sheet needs: names and counts on both sides, and the list of differences. What the offer to restore
  a text needs.
- The answer of `GET /v1/client-configuration`.
- A storage in memory, and a stand-in of the sync client that a test or a story puts in any of these states.

## Definition of done

- Each screen of [screens.md](../../screens.md) about the account can be filled from these types, checked one by one in the pull request.
- The package stays without React, storage library and network.

## Acceptance and verification

- The examples are checked against the types and against the format written in [design.md](../../design.md).
- The stand-in goes through every state in a test.

## Product QA

QA: none. No app uses it yet.

## Likely work sites and reading

- `client-core/src/`, `client-core/examples/`
- [X01](../../research/X01-protocol-spike.md) recommended protocol, [X06](../../research/X06-disputed-rules.md)

## Size and confidence drivers

The format is written. What is new is the interfaces. A mistake found later is corrected by a small pull request of its
own, announced to the other threads.
