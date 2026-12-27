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
import { ALGEBRA_CLASS } from "../examples/data"
import { createModel } from "../simulator/server"
import { FIELDS, iso, NOW, OFFLINE, ok, SERVER } from "./device"

// Two devices and the rules of the server. A task leaves an event or goes to it, and
// this event is deleted: the account deletes the tasks that it has on it, so what it
// hears first decides whether the task stays.

const { person } = IDENTITIES.google
const REFUSED: Json = { classId: "" }
const on = (event: string): Json => ({ personalEvent: event })
const CLASS: Json = { class: ALGEBRA_CLASS }
const OTHER_CLASS: Json = { class: { ...ALGEBRA_CLASS, uid: "other" } }
const create = (event: string): Edit => ({
  do: "create",
  kind: "personalEvent",
  record: event,
  fields: FIELDS,
})
const createTask = (record: string, event: string, text = record): Edit => ({
  do: "create",
  kind: "task",
  record,
  fields: { owner: on(event), text, done: false, position: "a0" },
})
const remove = (event: string): Edit => ({
  do: "delete",
  kind: "personalEvent",
  record: event,
})
const removeTask = (record: string): Edit => ({
  do: "delete",
  kind: "task",
  record,
})
const move = (record: string, owner: Json): Edit => ({
  do: "change",
  kind: "task",
  record,
  fields: { owner },
})
const type = (record: string, text: string): Edit => ({
  do: "change",
  kind: "task",
  record,
  fields: { text },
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

  /** `tabOf`: the storage of a device, for a second tab of it. */
  const createDevice = async (
    tabOf?: ReturnType<typeof createMemoryStorage>,
  ) => {
    let isAnswerLost = false
    let requestsLeft = Number.POSITIVE_INFINITY
    let onTheWay: readonly Edit[] = []
    let beforeServer = async () => {}
    const storage =
      tabOf ??
      createMemoryStorage({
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
          if (requestsLeft === 0) return OFFLINE
          requestsLeft -= 1
          const meanwhile = beforeServer
          beforeServer = async () => {}
          await meanwhile()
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
    if (!tabOf) {
      const { step } = await client.beginJoin(IDENTITIES.google)
      // The first one starts the account.
      if (step === "ask") await client.answerJoin("add")
    }
    return {
      storage,
      save,
      sync: client.syncNow,
      /** What the student does before the answer comes. */
      syncDuring: async (...edits: readonly Edit[]) => {
        onTheWay = edits
        await client.syncNow()
      },
      /** The same, and the network goes after this answer. */
      syncOnce: async (...edits: readonly Edit[]) => {
        onTheWay = edits
        requestsLeft = 1
        await client.syncNow()
        requestsLeft = Number.POSITIVE_INFINITY
      },
      /** What happens once a request has left, before the server reads it. */
      syncSlowly: async (meanwhile: () => Promise<void>) => {
        beforeServer = meanwhile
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
      readText: async (task: string) =>
        (await storage.read("all")).records.find(
          ({ record }) => record === task,
        )?.fields.text,
      /** The kind of each line, then the texts of its tasks. */
      readLines: async () =>
        (await storage.read("all")).offers.map(({ kind, tasks }) => [
          kind,
          ...tasks.map(({ fields }) => fields.text),
        ]),
      /** The texts of the tasks that this device offers, alone or with their event. */
      readOfferedTexts: async () =>
        (await storage.read("all")).offers
          .flatMap((offer) => [offer, ...offer.tasks])
          .flatMap(({ fields }) => fields.text ?? []),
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
  const openTab = () => createDevice(first.storage)
  return { first, second, openTab, readOwners, model }
}

const GONE = [undefined, undefined, undefined]
const LONG = "x".repeat(2001)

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

  it("is offered back when it goes to an event that another tab deleted", async () => {
    for (const isAnswerLost of [false, true]) {
      const { first, second, readOwners } = await createDevices(pageSize)
      const tasks = ["task", "other"]
      await first.save(createTask("other", "A"))
      await first.save(...tasks.map((task) => move(task, on("B"))))
      await first.sync()
      await first.save(remove("A"))
      await first.save(...tasks.map((task) => move(task, on("A"))))
      if (isAnswerLost) await first.loseAnswer()
      for (const task of tasks)
        expect(await readOwners(task)).toEqual([
          undefined,
          undefined,
          undefined,
        ])
      for (const device of [first, second])
        expect(
          (await device.readOfferedTexts()).map(String).toSorted(),
        ).toEqual(["other", "task"])
    }
  })

  it("is offered back when it goes from one event to another, both deleted", async () => {
    const { first, second, readOwners } = await createDevices(pageSize)
    // The account still has the task on A, whose screen does not show it any more.
    await first.save(
      move("task", on("C")),
      remove("A"),
      remove("B"),
      move("task", on("B")),
    )
    expect(await readOwners("task")).toEqual(GONE)
    for (const device of [first, second])
      expect(await device.readOfferedTexts()).toEqual(["task"])
  })

  it("goes where the student put it last, when the first event was deleted", async () => {
    const { first, second, readOwners } = await createDevices(pageSize)
    await second.save(remove("B"))
    await second.sync()
    await first.save(move("task", on("B")), move("task", on("C")))
    expect(await first.readQueue()).toHaveLength(1)
    expect(await readOwners("task")).toEqual([on("C"), on("C"), on("C")])
    for (const device of [first, second])
      expect(await device.readOfferedTexts()).toEqual([])
  })

  it("keeps the text typed on this device, before or after the move", async () => {
    for (const edits of [
      [type("task", "important"), move("task", on("B"))],
      [move("task", on("B")), type("task", "important")],
    ]) {
      const { first, second, readOwners } = await createDevices(pageSize)
      await second.save(remove("B"))
      await second.sync()
      await first.save(...edits)
      await readOwners("task")
      expect(await first.readOfferedTexts()).toEqual(["important"])
    }
  })

  // The account never had the move to B, whose deletion takes the task along (D02).
  it.each([
    ["an event", on("C")],
    ["its first event", on("A")],
    ["a class", CLASS],
    ["another class", OTHER_CLASS],
  ])(
    "stays on %s, where another device moved it later than the deleted event",
    async (_name, owner) => {
      for (const how of ["offline", "answer lost", "deleted meanwhile"]) {
        const { first, second, readOwners } = await createDevices(pageSize)
        if (how === "deleted meanwhile") {
          await first.save(move("task", on("B")))
          await first.syncOnce(remove("B"))
        } else {
          await first.save(move("task", on("B")))
          if (how === "answer lost") await first.loseAnswer()
          await first.save(remove("B"))
        }
        await second.sync()
        // To its first event: from another one, else nothing changes there.
        await second.save(move("task", on("D")), move("task", owner))
        await second.sync()
        // The deletion is sent once more.
        await first.loseAnswer()
        expect(await readOwners("task")).toEqual([owner, owner, owner])
        for (const device of [first, second])
          expect(await device.readLines()).toEqual([])
      }
    },
  )

  it("goes with the deleted event, when another device moved it earlier", async () => {
    const { first, second, readOwners } = await createDevices(pageSize)
    await second.save(move("task", CLASS))
    await second.sync()
    await first.save(move("task", on("B")), remove("B"))
    expect(await readOwners("task")).toEqual(GONE)
    for (const device of [first, second])
      expect(await device.readLines()).toEqual([])
  })

  it("goes when the student deletes it, wherever another device moved it later", async () => {
    const { first, second, readOwners } = await createDevices(pageSize)
    await first.save(move("task", on("B")), removeTask("task"), remove("B"))
    await second.save(move("task", CLASS))
    await second.sync()
    expect(await readOwners("task")).toEqual(GONE)
  })

  // The deletion of the task had not seen this text, and the later one of its event had.
  it("leaves the deletions in their order: a text typed elsewhere is still offered", async () => {
    const { first, second } = await createDevices(pageSize)
    await first.save(createTask("other", "D"))
    await first.sync()
    await second.sync()
    await second.save(type("task", "important"))
    await second.sync()
    await first.syncOnce(remove("B"), removeTask("task"))
    await first.save(remove("A"), move("other", on("A")))
    for (const device of [first, second, first, second]) await device.sync()
    // The other one went to an event that was deleted already.
    expect(await second.readOfferedTexts()).toEqual(["important", "other"])
  })

  it("is offered back when it moves while the deletion of that event arrives", async () => {
    const { first, second, readOwners } = await createDevices(pageSize)
    await second.save(remove("B"))
    await second.sync()
    await first.syncDuring(move("task", on("B")))
    expect(await readOwners("task")).toEqual([undefined, undefined, undefined])
    for (const device of [first, second])
      expect(await device.readOfferedTexts()).toEqual(["task"])
  })

  it("is offered back once when its creation has no answer yet, and it moves to that event", async () => {
    for (const isMovedFirst of [true, false]) {
      const { first, second, readOwners } = await createDevices(pageSize)
      await second.save(remove("B"))
      await second.sync()
      await first.save(createTask("new", "A"))
      await first.loseAnswer()
      if (isMovedFirst) {
        await first.save(move("new", on("B")))
        await first.sync()
      } else await first.syncDuring(move("new", on("B")))
      expect(await readOwners("new")).toEqual([undefined, undefined, undefined])
      expect(await first.readOfferedTexts()).toEqual(["new"])
    }
  })

  it("keeps a text typed while its move to an event that is gone loses", async () => {
    const { first, second, readOwners } = await createDevices(pageSize)
    await first.save(move("task", on("B")))
    await second.save(move("task", on("C")), remove("B"))
    await second.sync()
    await first.syncDuring(type("task", "important"))
    expect(await readOwners("task")).toEqual([on("C"), on("C"), on("C")])
    expect(await second.readText("task")).toBe("important")
    for (const device of [first, second])
      expect(await device.readOfferedTexts()).toEqual([])
  })

  it("is deleted with the event where both devices put it, one of them too late", async () => {
    const { first, second, readOwners } = await createDevices(pageSize)
    await second.save(move("task", on("B")))
    await second.sync()
    await second.save(remove("B"))
    await second.sync()
    await first.syncDuring(move("task", on("B")))
    expect(await readOwners("task")).toEqual([undefined, undefined, undefined])
  })

  it("keeps a text typed while the page brings the task on another event", async () => {
    const { first, second, readOwners } = await createDevices(pageSize)
    await first.save(move("task", on("B")))
    await first.sync()
    await second.sync()
    await second.save(move("task", on("C")), remove("B"))
    await second.sync()
    await first.syncDuring(type("task", "important"))
    expect(await readOwners("task")).toEqual([on("C"), on("C"), on("C")])
    expect(await second.readText("task")).toBe("important")
    expect(await first.readOfferedTexts()).toEqual([])
  })

  it("stays with its move until the account answers", async () => {
    const { first, second } = await createDevices(pageSize)
    await second.save(remove("B"))
    await second.sync()
    await first.syncOnce(move("task", on("B")))
    expect(await first.readOwner("task")).toEqual(on("B"))
    expect(await first.readQueue()).toHaveLength(1)
    expect(await first.readOfferedTexts()).toEqual([])
  })

  it("stays where another device put it later, when its move loses", async () => {
    const { first, second, readOwners } = await createDevices(pageSize)
    await second.save(remove("B"))
    await second.sync()
    await first.syncOnce(move("task", on("B")))
    await second.save(move("task", on("C")))
    await second.sync()
    expect(await readOwners("task")).toEqual([on("C"), on("C"), on("C")])
    expect(await first.readOfferedTexts()).toEqual([])
  })

  it("goes with the event at once when its creation was refused", async () => {
    const { first, second } = await createDevices(pageSize)
    const tooLong = "a".repeat(5000)
    await first.save(createTask("new", "A", tooLong))
    await first.sync()
    expect(await first.readQueue()).toHaveLength(1)
    await second.save(remove("B"))
    await second.sync()
    await first.syncOnce(move("new", on("B")))
    expect(await first.readOwner("new")).toBeUndefined()
    expect(await first.readQueue()).toEqual([])
    expect(await first.readOfferedTexts()).toEqual([tooLong])
  })

  it("stays until the account answers when only its text was refused", async () => {
    const { first, second, readOwners } = await createDevices(pageSize)
    await first.save(type("task", LONG))
    await first.sync()
    expect(await first.readQueue()).toHaveLength(1)
    await second.save(remove("B"))
    await second.sync()
    await first.syncOnce(move("task", on("B")))
    expect(await first.readOwner("task")).toEqual(on("B"))
    expect(await first.readOfferedTexts()).toEqual([])
    expect(await readOwners("task")).toEqual(GONE)
    expect(await first.readOfferedTexts()).toEqual([LONG])
    expect(await second.readOfferedTexts()).toEqual(["task"])
  })

  it("is deleted with the event it is on, wherever the account has it", async () => {
    const { first, readOwners } = await createDevices(pageSize)
    await first.save(move("task", on("B")), remove("B"))
    expect(await readOwners("task")).toEqual([undefined, undefined, undefined])
  })
})

describe.each([1, 2, 50])(
  "a new task that moved, in pages of %i",
  (pageSize) => {
    /** The deletion of B is on its way to the first device, which has not heard of it. */
    const start = async () => {
      const devices = await createDevices(pageSize)
      await devices.second.save(remove("B"))
      await devices.second.sync()
      return devices
    }
    const createAndMove = [createTask("new", "A"), move("new", on("B"))]

    /** The account has it on A, and the first device never heard so. Its move waits. */
    const startWithLostAnswer = async (later: readonly Edit[]) => {
      const devices = await createDevices(pageSize)
      const { first, second, openTab } = devices
      const tab = await openTab()
      await first.syncSlowly(async () => {
        await tab.save(createTask("new", "A"))
        await tab.loseAnswer()
        await tab.save(move("new", on("B")))
        await second.sync()
        await second.save(...later, remove("B"))
        await second.sync()
      })
      return devices
    }

    it("stays until the account answers, and is offered once", async () => {
      const { first, second, readOwners } = await start()
      await first.syncOnce(...createAndMove)
      expect(await first.readOwner("new")).toEqual(on("B"))
      expect(await first.readQueue()).toHaveLength(2)
      expect(await first.readLines()).toEqual([])
      expect(await readOwners("new")).toEqual(GONE)
      expect(await first.readLines()).toEqual([["task"]])
      expect(await first.readOfferedTexts()).toEqual(["new"])
      expect(await second.readOfferedTexts()).toEqual([])
    })

    it("stays where the student puts it while it waits", async () => {
      const { first, readOwners } = await start()
      await first.syncOnce(...createAndMove)
      await first.save(move("new", on("C")))
      expect(await readOwners("new")).toEqual([on("C"), on("C"), on("C")])
      expect(await first.readLines()).toEqual([])
    })

    it("is offered with the text typed while it waits", async () => {
      const { first, readOwners } = await start()
      await first.syncOnce(...createAndMove)
      await first.save(type("new", "last"))
      expect(await readOwners("new")).toEqual(GONE)
      expect(await first.readOfferedTexts()).toEqual(["last"])
    })

    it("is deleted everywhere when only the answer to its creation was lost", async () => {
      const { first, second, readOwners } = await startWithLostAnswer([])
      expect(await readOwners("new")).toEqual(GONE)
      for (const device of [first, second])
        expect(await device.readOfferedTexts()).toEqual(["new"])
    })

    it("stays where another device puts it later, after a lost answer", async () => {
      const { first, second, readOwners } = await startWithLostAnswer([
        move("new", on("C")),
      ])
      expect(await readOwners("new")).toEqual([on("C"), on("C"), on("C")])
      for (const device of [first, second])
        expect(await device.readOfferedTexts()).toEqual([])
    })

    it("goes at once when the same answer refuses its creation", async () => {
      const { first, readOwners } = await start()
      await first.save(
        createTask("new", "A"),
        type("new", LONG),
        move("new", on("B")),
      )
      await first.syncOnce()
      expect(await readOwners("new")).toEqual(GONE)
      expect(await first.readLines()).toEqual([["personalEvent", LONG]])
    })

    it("goes at once with the event on which it was created", async () => {
      const { first, readOwners } = await start()
      await first.syncOnce(createTask("new", "B"))
      expect(await first.readOwner("new")).toBeUndefined()
      expect(await first.readLines()).toEqual([["personalEvent", "new"]])
      expect(await readOwners("new")).toEqual(GONE)
      expect(await first.readLines()).toEqual([["personalEvent", "new"]])
    })

    it("without a move, stays where the same page brings it, with a text typed since", async () => {
      const { first, second, openTab, readOwners } =
        await createDevices(pageSize)
      const tab = await openTab()
      await first.syncSlowly(async () => {
        await tab.save(createTask("new", "B"))
        await tab.loseAnswer()
        await second.sync()
        await second.save(move("new", on("C")), remove("B"))
        await second.sync()
        await tab.save(type("new", "since"))
      })
      expect(await readOwners("new")).toEqual([on("C"), on("C"), on("C")])
      expect(await second.readText("new")).toBe("since")
      for (const device of [first, second])
        expect(await device.readOfferedTexts()).toEqual([])
    })

    it("is on the event when a restore brings that one back meanwhile", async () => {
      const { first, second, readOwners, model } = await createDevices(pageSize)
      model.backUp()
      await second.save(remove("B"))
      await second.sync()
      await first.syncOnce(...createAndMove)
      model.restore(0)
      expect(await readOwners("new")).toEqual([on("B"), on("B"), on("B")])
      expect(await first.readLines()).toEqual([])
    })

    it("refused later, stays on the screen until it is corrected", async () => {
      const { first, readOwners } = await start()
      await first.syncOnce(
        createTask("new", "A"),
        type("new", LONG),
        move("new", on("B")),
      )
      await first.sync()
      expect(await first.readOwner("new")).toEqual(on("B"))
      expect(await first.readLines()).toEqual([])
      await first.save(type("new", "short"))
      expect(await readOwners("new")).toEqual(GONE)
      expect(await first.readOfferedTexts()).toEqual(["short"])
    })
  },
)

it("waits with one change, however often the task moved", async () => {
  const { first, readOwners } = await createDevices(50)
  for (let turn = 0; turn < 50; turn += 1)
    await first.save(move("task", on("B")), move("task", on("C")))
  expect(await first.readQueue()).toHaveLength(1)
  expect(await readOwners("task")).toEqual([on("C"), on("C"), on("C")])
})

// The account took the first move alone, and deleted the task with the event. A deleted
// id never comes back, so the second move is late, like any edit of a deleted item.
it.each([
  ["its answer was lost", "loseAnswer"],
  ["its answer was on its way", "syncDuring"],
] as const)(
  "is offered back when a first move left alone, and %s",
  async (_name, how) => {
    const { first, second, readOwners } = await createDevices(50)
    await second.save(remove("B"))
    await second.sync()
    await first.save(move("task", on("B")))
    const last = move("task", on("C"))
    if (how === "syncDuring") await first.syncDuring(last)
    else {
      await first.loseAnswer()
      await first.save(last)
    }
    expect(await readOwners("task")).toEqual([undefined, undefined, undefined])
    for (const device of [first, second])
      expect(await device.readOfferedTexts()).toEqual(["task"])
  },
)
