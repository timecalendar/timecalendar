import { describe, expect, it } from "vitest"
import type { AnyRecord } from "../../../src/sync/contract"
import { EXCHANGES, type ServerState } from "../examples"
import {
  exchange,
  type Known,
  ServerCalendars,
  type Stored,
  type StoredAccount,
} from "./server"

// The server of the simulator answers as the examples of the contract say.

function load(before: ServerState) {
  const calendars = new ServerCalendars()
  for (const { address, calendar, customData } of before.calendars)
    calendars.add(address, calendar, customData)
  const records = before.records.map(
    (one) =>
      [
        `${one.kind}/${one.record}`,
        "fields" in one
          ? {
              ...one,
              fields: Object.fromEntries(
                Object.entries(one.fields).map(([name, field]) => [
                  name,
                  { ...field, typed: Date.parse(field.typed) },
                ]),
              ),
            }
          : { ...one, deletedAt: Date.parse(before.now) },
      ] as [string, Stored],
  )
  const known = before.accepted.map(
    ({ result, written }) =>
      [result.id, { result, wrote: written }] as [string, Known],
  )
  const account: StoredAccount = {
    ...before.account,
    restores: [...before.account.restores],
    records: new Map(records),
    known: new Map(known),
  }
  return { account, calendars }
}

const byRecord = (records: readonly AnyRecord[]) =>
  records.toSorted((a, b) => a.version - b.version)

describe("the server of the simulator", () => {
  it.each(EXCHANGES)("follows: $name", ({ before, request, answer }) => {
    const { account, calendars } = load(before)
    const found = exchange(account, calendars, request, {
      now: Date.parse(before.now),
      newEpoch: () => before.nextEpoch ?? "no epoch",
    })
    expect({ ...found, records: byRecord(found.records) }).toEqual(answer)
  })
})
