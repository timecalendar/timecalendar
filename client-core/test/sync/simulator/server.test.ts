import { describe, expect, it } from "vitest"
import type { AnyRecord } from "../../../src/sync/contract"
import { EXCHANGES, type ServerState } from "../examples"
import { deleteEventShowing, SHOWN_TASKS } from "../examples/shownTasks"
import {
  createModel,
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

  it.each(SHOWN_TASKS)(
    "deletes an event whose `tasks` holds %s",
    (_, tasks, isBack) => {
      const { before, request } = deleteEventShowing(tasks)
      const { account, calendars } = load(before)
      const { records } = exchange(account, calendars, request, {
        now: Date.parse(before.now),
        newEpoch: () => "no epoch",
      })
      const task = records.find(({ kind }) => kind === "task")
      expect(task).toMatchObject({ deleted: true })
      expect(task && "discarded" in task).toBe(isBack)
    },
  )

  it("lets an exam go back to automatic, on an event too", () => {
    let ids = 0
    const now = Date.parse("2026-10-01T08:00:00Z")
    const model = createModel({
      now: () => now,
      newId: () => `id-${(ids += 1)}`,
      pageSize: 100,
    })
    const begun = model.startAccount("person", { person: "person" })
    if (!("answer" in begun)) throw new Error("No account")
    const set = { title: "Oral", color: "#112233", exam: "yes" }
    const time = {
      startsAt: "2026-10-02T08:00:00.000Z",
      endsAt: "2026-10-02T09:00:00.000Z",
    }
    const at = new Date(now).toISOString()
    const head = { kind: "personalEvent", record: "event", at, seen: 0 }
    const answer = model.sync("person", {
      account: begun.answer.account?.id ?? "",
      epoch: null,
      position: 0,
      sentAt: at,
      format: 1,
      changes: [
        { ...head, id: "creation", set: { ...set, time } },
        { ...head, id: "clear", set: { exam: null } },
      ],
    })
    expect(answer).toMatchObject({
      answer: { results: [{ status: "ok" }, { status: "ok" }] },
    })
  })
  // The same steps on the real server: `account-deletion.test.ts`. A new login is
  // another person for both.
  it("says of an account of the erased login that it is another one", () => {
    let ids = 0
    const model = createModel({
      now: () => 0,
      newId: () => `id-${(ids += 1)}`,
      pageSize: 100,
    })
    const start = (person: string) => {
      const begun = model.startAccount(person, { person })
      if (!("answer" in begun)) throw new Error("No account")
      return begun.answer.account?.id ?? ""
    }
    const name = (person: string, account: string) =>
      model.matchCalendars(person, { account, tokens: [] })
    const first = start("old login")
    model.deleteAccount("old login")
    const second = start("new login")
    model.deleteAccount("new login")

    expect(name("old login", first)).toEqual({ error: "ACCOUNT_DELETED" })
    expect(name("new login", second)).toEqual({ error: "ACCOUNT_DELETED" })
    expect(name("new login", first)).toEqual({ error: "OTHER_ACCOUNT" })
    expect(model.startAccount("new login", { person: "new login" })).toEqual({
      error: "ACCOUNT_DELETED",
    })
  })
})
