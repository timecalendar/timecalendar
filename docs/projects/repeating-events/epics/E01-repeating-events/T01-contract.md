---
kind: ticket
id: T01
epic: E01
status: planned
traces-to: [P04, D02, D04]
depends-on: [T02]
size: M
confidence: medium
---

# T01: The account accepts a series

## Outcome

An account stores a series, its changed dates and its hidden days, and gives them back whole on every device. Nothing changes for an app in use.

## Scope

- First, the names and functions quoted in [design.md](../../design.md) are checked against `main`, and the design is corrected if they moved.
- Contract: `repeat` and `partOf` on `personalEvent`, with the types `Repeat` and `DateOf` of [T02](T02-dates.md), the kind `dateMark`, `SYNC_FORMAT` 2, the two new uses of `getDerivedId`, the examples in `sync.json`.
- Server: the checks of the new fields and kind, the generated documents and clients.
- Both apps compile with the new kind and have no place for it yet. Their lists of tables leave `dateMark` out (`KIND_TABLES` and `REQUIRED` on the phone, `KIND_TABLES` and `tableOf` on the
  website), so it stays in `sync_unknown` or in `otherKinds`, and nothing shows it.
- Both apps go on saying format 1. `client-core/src/sync/format/index.ts` gains `PHONE_SYNC_FORMAT` and `WEBSITE_SYNC_FORMAT`, both 1. Each app passes its own to the engine, and
  `mobile/app.config.ts` and `mobile/runtime-version.test.ts` read the one of the phone. [T04](T04-phone-shows.md) and [T07](T07-web-shows.md) remove them. Until one app says 2, the list of
  format 2 can still be corrected.
- The engine takes the format from the app, without a default: an app that forgets its number must not compile, or it would say 2 without a place for the new fields.
- A write path for a value that nobody typed, in `queueEdit` and in the write functions of both apps: create or fill as a repair, with what the device had seen, and a typed change on the same record in the
  same transaction. Today the website joins the two in one creation, and the phone has no repair at creation.
  On the phone, the undo of a deletion uses it too. When the account has sent the item back and no text differs, what the phone kept for the deleted one without showing it is put back in the
  item that is there: only the fields that it has never had, and only in the same account. No second item is made for them.
- The switch of the line "Répéter" ([design.md](../../design.md#rollout-and-rollback)): two flags, `repeat-phone` and `repeat-web`, and a version `repeat` in `client_version_limit`, read by a
  service of its own next to `AccountSwitches`. Both are off without a setting and on in the local environment. `readConfiguration` reads `repeat` apart from the rest: missing or strange means
  not offered, and the rest is read as before.

**Two pull requests:** the contract, the server, the clients, the switch and the lists of kinds first, then the write path of a repair in both apps.

**Each part waits for [Cloud sync](../../../cloud-sync/roadmap.md)** as the [roadmap](../../roadmap.md#what-may-be-merged-when) says. The first one is announced to its threads before it opens.

## Definition of done

- The random scripts of the simulator write series, changed dates and marks as plain records, with one device in format 1, and all devices end identical. That device has the frozen list of fields and kinds of the day before T01, not only its number.
- Every planted bug of the simulator is still found. The new fields and the new kind have their own scripts, planted bugs and rules in its judge, in the same pull request as the contract, on
  the model. On the real server they run with the ticket "Joining the engine and the server" of [Cloud sync](../../../cloud-sync/roadmap.md), whose second half is not on `main` yet.
  Whichever of the two pull requests merges second plays them there: every script written by hand, and at least 1,000 random ones of `--series`. This is done before an app says format 2, and
  before the first 4.0.0 production candidate.
- The runtime version of the phone is the same before and after this ticket.
- Each app has a test that the number it sends is its own. On the phone it is also the `syncFormat` of `storedData` in `mobile/app.config.ts`.
- A device in format 1 that keeps a series and its marks as unknown finds no difference in a full download and queues nothing. After a restore of the server it gives them back whole.
- A script of the simulator updates a device to this ticket, goes back to the code from before, and updates it again, with a repair that names `repeat`, `partOf` or a `dateMark` waiting in the
  queue: all devices end identical, and nothing blocks the queue. An update over the air can be taken back within one runtime version.
- `client-core/test/sync/format.test.ts` holds the names, the types and the required fields of format 2 next to those of format 1, which do not change.
- `sync-limits.test.ts` of the server still wants exactly the fields and kinds of `client-core`.
- Every value outside the rule of [design.md](../../design.md#data-and-contracts) is refused, and each valid one is stored as sent.
- The server refuses exactly the rules that `client-core` cannot read, except for a zone that it does not know, which it accepts by its shape: one list of cases in the examples, run by both. Otherwise a student sees one date where another device shows a series.
  The zone is a name with its capitals, like `Europe/Paris` or `UTC`, never an offset like `+02:00`. The spellings that Node accepts and a phone does not are tried on both phone systems and added to the list.

## Acceptance and verification

- Two offline devices hide two dates. Two change the place and the title of one date.
- A value written as a repair loses against one typed elsewhere, in both orders of arrival.
- The tests of the server on the real Postgres, as for the other kinds.

## Product QA

QA: deferred-to-epic E01. No app shows or writes the new fields yet. J5 and J8 exercise it.

## Likely work sites and reading

- `client-core/src/sync/contract/{kinds,messages}.ts`, `engine/{derivedIds,queueEdit}.ts`, `test/sync/simulator/`
- `server/src/modules/sync/kinds/`, `web/src/modules/sync/store/accountRows.ts`, `mobile/src/db/record-kinds.ts`
- [D02 of Cloud sync](../../../cloud-sync/decisions/D02-conflict-rules.md)

## Size and confidence drivers

Many small places, each with a model to follow: the marks on classes. The unknown is what Cloud sync changes before then.
