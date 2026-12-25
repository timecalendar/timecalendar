import { describe, expect, it } from "vitest"
import { compare } from "../../../src/sync/comparison"
import type {
  Edit,
  Json,
  NetworkAnswer,
  SyncAnswer,
} from "../../../src/sync/contract"
import { createSyncClient, queueEdit } from "../../../src/sync/engine"
import { createMemoryStorage, IDENTITIES } from "../../../src/sync/testing"
import { createModel } from "../simulator/server"
import { FIELDS, iso, NOW, OFFLINE, ok, SERVER } from "./device"

// Two devices and the rules of the server. A task leaves an event or goes to it, and
// this event is deleted: the account deletes the tasks that it has on it, so what it
// hears first decides whether the task stays.

const { person } = IDENTITIES.google
const REFUSED: Json = { classId: "" }
const on = (event: string): Json => ({ personalEvent: event })
const create = (event: string): Edit => ({
  do: "create",
  kind: "personalEvent",
  record: event,
  fields: FIELDS,
})
const createTask = (record: string, event: string): Edit => ({
  do: "create",
  kind: "task",
  record,
  fields: { owner: on(event), text: record, done: false, position: "a0" },
})
const remove = (event: string): Edit => ({
  do: "delete",
  kind: "personalEvent",
  record: event,
})
const move = (record: string, owner: Json): Edit => ({
  do: "change",
  kind: "task",
  record,
  fields: { owner },
})

/** Both know the events A to D, and a task on A. A minute between two edits. */
async function createDevices(pageSize: number) {
  let now = NOW
  let ids = 0
  const newId = () => {
    ids += 1
    return `50000000-0000-4000-8000-${String(ids).padStart(12, "0")}`
  }
  const model = createModel({ now: () => now, newId, pageSize })
  const read = <T>(given: { answer: T } | { error: string }): T => {
    if ("error" in given) throw new Error(given.error)
    return given.answer
  }

  const createDevice = async () => {
    let isAnswerLost = false
    let onTheWay: readonly Edit[] = []
    const storage = createMemoryStorage({
      keeps: "device",
      queueEdit,
      newId,
      now: () => iso(now),
    })
    const save = async (...edits: readonly Edit[]) => {
      for (const edit of edits) {
        now += 60_000
        await storage.save([edit])
      }
    }
    const client = createSyncClient({
      storage,
      network: {
        sync: async (request): Promise<NetworkAnswer<SyncAnswer>> => {
          const answer = structuredClone(read(model.sync(person, request)))
          const edits = onTheWay
          onTheWay = []
          await save(...edits)
          return isAnswerLost ? OFFLINE : ok(answer)
        },
        readAccount: () => Promise.resolve(ok(read(model.readAccount(person)))),
        startAccount: (request) =>
          Promise.resolve(ok(read(model.startAccount(person, request)))),
        matchCalendars: (request) =>
          Promise.resolve(ok(read(model.matchCalendars(person, request)))),
      },
      platform: { now: () => now, newId, random: () => 0.5 },
      server: SERVER,
      whenDeleted: "keepData",
      format: 1,
      compare,
    })
    await client.start()
    const { step } = await client.beginJoin(IDENTITIES.google)
    // The first one starts the account.
    if (step === "ask") await client.answerJoin("add")
    return {
      save,
      sync: client.syncNow,
      /** What the student does before the answer comes. */
      syncDuring: async (...edits: readonly Edit[]) => {
        onTheWay = edits
        await client.syncNow()
      },
      loseAnswer: async () => {
        isAnswerLost = true
        await client.syncNow()
        isAnswerLost = false
      },
      readQueue: async () => (await storage.read("all")).queue,
      readOwner: async (task: string) =>
        (await storage.read("all")).records.find(
          ({ record }) => record === task,
        )?.fields.owner,
    }
  }

  const first = await createDevice()
  await first.save(...["A", "B", "C", "D"].map(create), createTask("task", "A"))
  await first.sync()
  const second = await createDevice()
  /** Where the task is in the end, on both devices and in the account. */
  const readOwners = async (task: string) => {
    for (const device of [first, second, first, second]) await device.sync()
    expect(await first.readQueue()).toEqual([])
    return [
      await first.readOwner(task),
      await second.readOwner(task),
      model.read(person).find(({ record }) => record === task)?.fields?.owner,
    ]
  }
  return { first, second, readOwners }
}

describe.each([1, 2, 50])("a task that moved, in pages of %i", (pageSize) => {
  it("stays where another device put it, after a refusal that came late", async () => {
    const { first, second, readOwners } = await createDevices(pageSize)
    await first.save(move("task", REFUSED))
    await first.syncDuring(move("task", on("C")))
    await second.sync()
    await second.save(move("task", on("D")))
    await second.sync()
    await first.sync()
    expect(await first.readOwner("task")).toEqual(on("D"))
    expect(await first.readQueue()).toEqual([])
    await first.save(remove("C"))
    expect(await readOwners("task")).toEqual([on("D"), on("D"), on("D")])
  })

  it("leaves the deleted event with its latest move, and the time of this one", async () => {
    const { first, second, readOwners } = await createDevices(pageSize)
    await first.save(move("task", on("B")))
    await second.save(move("task", on("B")), move("task", on("A")))
    await second.sync()
    await first.save(remove("A"), move("task", on("C")))
    expect(await readOwners("task")).toEqual([on("C"), on("C"), on("C")])
  })

  it("goes to an event that was created after the deletion", async () => {
    const { first, readOwners } = await createDevices(pageSize)
    await first.save(move("task", on("B")), remove("A"))
    await first.save(create("E"), move("task", on("E")))
    expect(await readOwners("task")).toEqual([on("E"), on("E"), on("E")])
  })

  it("stays when the answer to its creation was lost", async () => {
    const { first, readOwners } = await createDevices(pageSize)
    await first.save(createTask("new", "A"))
    await first.loseAnswer()
    await first.save(move("new", on("B")), remove("A"), move("new", on("C")))
    expect(await readOwners("new")).toEqual([on("C"), on("C"), on("C")])
  })

  it("stays, without its event, when it goes back to one that another tab deleted", async () => {
    for (const isAnswerLost of [false, true]) {
      const { first, readOwners } = await createDevices(pageSize)
      const tasks = ["task", "other"]
      await first.save(createTask("other", "A"))
      await first.save(...tasks.map((task) => move(task, on("B"))))
      await first.sync()
      await first.save(remove("A"))
      await first.save(...tasks.map((task) => move(task, on("A"))))
      if (isAnswerLost) await first.loseAnswer()
      for (const task of tasks)
        expect(await readOwners(task)).toEqual([on("A"), on("A"), on("A")])
    }
  })

  it("stays when it went from one deleted event to another", async () => {
    const { first, readOwners } = await createDevices(pageSize)
    await first.save(move("task", on("C")), remove("A"), remove("B"))
    await first.save(move("task", on("B")))
    expect(await readOwners("task")).toEqual([on("B"), on("B"), on("B")])
  })

  // No order keeps both: one of the two events is deleted while a task is on it.
  it("is one of the two that stays, when they cross between deleted events", async () => {
    const { first, readOwners } = await createDevices(pageSize)
    await first.save(createTask("other", "B"))
    await first.sync()
    await first.save(move("task", on("C")), move("other", on("C")))
    await first.save(remove("A"), remove("B"))
    await first.save(move("task", on("B")), move("other", on("A")))
    expect(await readOwners("task")).toEqual([undefined, undefined, undefined])
    expect(await readOwners("other")).toEqual([on("A"), on("A"), on("A")])
  })

  it("is deleted with the event it is on, wherever the account has it", async () => {
    const { first, readOwners } = await createDevices(pageSize)
    await first.save(move("task", on("B")), remove("B"))
    expect(await readOwners("task")).toEqual([undefined, undefined, undefined])
  })
})

it("waits with one change, however often the task moved", async () => {
  const { first, readOwners } = await createDevices(50)
  for (let turn = 0; turn < 50; turn += 1)
    await first.save(move("task", on("B")), move("task", on("C")))
  expect(await first.readQueue()).toHaveLength(1)
  expect(await readOwners("task")).toEqual([on("C"), on("C"), on("C")])
})
