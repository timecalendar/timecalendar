/** @jest-environment ./jest/node-environment.js */

import { act, renderHook } from "@testing-library/react-native"

import { calendarEvents, db } from "@/db"
import { recordUnknownError } from "@/firebase"
import {
  clearAppDatabase,
  migrateAppDatabase,
} from "@/test-support/app-database"
import type { NodeExpoDatabase } from "@/test-support/node-expo-sqlite"
import {
  classRow,
  insertCalendars,
  insertOldTask,
  ownerOf,
  readTaskRows,
  screensToFollow,
} from "@/test-support/task-database"

import { useChecklist, useChecklistActions } from "./hooks"

jest.mock("expo-sqlite", () =>
  jest.requireActual<object>("@/test-support/node-expo-sqlite"),
)
jest.unmock("drizzle-orm/expo-sqlite")
jest.unmock("drizzle-orm/expo-sqlite/migrator")
jest.mock("expo-crypto", () => ({
  randomUUID: () =>
    jest
      .requireActual<typeof import("node:crypto")>("node:crypto")
      .randomUUID(),
}))
jest.mock("@/firebase", () => ({ recordUnknownError: jest.fn() }))

const mockRecord = recordUnknownError as jest.Mock

let database: NodeExpoDatabase

beforeAll(async () => {
  database = await migrateAppDatabase()
})

beforeEach(() => {
  clearAppDatabase(database)
  mockRecord.mockReset()
  insertCalendars("cal-1")
  db.insert(calendarEvents)
    .values([classRow({ uid: "C-1" })])
    .run()
})

/** The list of a class as its screen uses it. */
async function openList(
  eventUid = "C-1",
  isAway = false,
  onText?: (uuid: string, isSaved: boolean) => void,
) {
  const { result } = await renderHook(() => {
    const items = useChecklist(eventUid)
    return {
      items,
      actions: useChecklistActions(eventUid, items, isAway, onText),
    }
  })
  return {
    result,
    uuids: () => result.current.items.map(({ uuid }) => uuid),
    act: (run: (actions: typeof result.current.actions) => unknown) =>
      act(async () => {
        await run(result.current.actions)
        await screensToFollow()
      }),
  }
}

/** Every write of a task fails from here. */
const breakWrites = () => {
  database.onExecute = (source) => {
    if (/^(insert|update|delete)/iu.test(source)) throw new Error("disk full")
  }
}

describe("useChecklist", () => {
  it("gives the tasks of the class, in order, also those with a padded id", async () => {
    insertOldTask("b", "C-1", 2)
    insertOldTask("a", " C-1 ", 1)
    insertOldTask("other", "C-10", 1)
    const list = await openList()
    expect(list.uuids()).toEqual(["a", "b"])
  })

  it("is empty without a task", async () => {
    expect((await openList()).uuids()).toEqual([])
  })
})

describe("useChecklistActions", () => {
  it("adds a blank task at the end, on its class, and gives its id", async () => {
    insertOldTask("a", "C-1", 1)
    const list = await openList()
    let added: string | undefined
    await list.act((actions) => {
      added = actions.add()
    })
    expect(list.uuids()).toEqual(["a", added])
    expect(list.result.current.items[1]).toMatchObject({
      content: "",
      isChecked: false,
      order: 2,
    })
    expect(ownerOf(added!)).toMatchObject({ class: { title: "Algèbre TD" } })
    expect(list.result.current.actions.failed).toBe(false)
  })

  it("changes the text and the tick", async () => {
    insertOldTask("a", "C-1")
    const list = await openList()
    await list.act((actions) => actions.setContent("a", "Lab coat"))
    await list.act((actions) => actions.setChecked("a", true))
    expect(list.result.current.items[0]).toMatchObject({
      content: "Lab coat",
      isChecked: true,
    })
  })

  it("moves a task up and down, and stops at the ends", async () => {
    for (const [index, uuid] of ["a", "b", "c"].entries())
      insertOldTask(uuid, "C-1", index + 1)
    const list = await openList()
    await list.act((actions) => actions.moveUp("c"))
    expect(list.uuids()).toEqual(["a", "c", "b"])
    await list.act((actions) => actions.moveDown("a"))
    expect(list.uuids()).toEqual(["c", "a", "b"])
    const before = [...readTaskRows()]
    await list.act((actions) => actions.moveUp("c"))
    await list.act((actions) => actions.moveDown("b"))
    await list.act((actions) => actions.moveUp("gone"))
    expect([...readTaskRows()]).toEqual(before)
  })

  it("saves the order of a drag, and says that it did", async () => {
    for (const [index, uuid] of ["a", "b", "c"].entries())
      insertOldTask(uuid, "C-1", index + 1)
    const list = await openList()
    let saved: boolean | undefined
    await list.act(async (actions) => {
      saved = await actions.reorder(["b", "gone", "c"])
    })
    expect(saved).toBe(true)
    expect(list.uuids()).toEqual(["b", "c", "a"])
  })

  it("removes a task and numbers the others again", async () => {
    for (const [index, uuid] of ["a", "b", "c"].entries())
      insertOldTask(uuid, "C-1", index + 1)
    const list = await openList()
    await list.act((actions) => actions.remove("b"))
    expect(
      list.result.current.items.map(({ uuid, order }) => [uuid, order]),
    ).toEqual([
      ["a", 1],
      ["c", 2],
    ])
  })

  it("records a write that failed, shows it, and gives no id to focus", async () => {
    const list = await openList()
    breakWrites()
    let added: string | undefined = "sentinel"
    await list.act((actions) => {
      added = actions.add()
    })
    expect(added).toBeUndefined()
    expect(list.uuids()).toEqual([])
    expect(mockRecord).toHaveBeenCalledWith(
      expect.any(Error),
      "event-checklists/add",
    )
    expect(list.result.current.actions.failed).toBe(true)
  })

  it("says that an order was not saved", async () => {
    insertOldTask("a", "C-1", 1)
    insertOldTask("b", "C-1", 2)
    const list = await openList()
    breakWrites()
    let saved: boolean | undefined
    await list.act(async (actions) => {
      saved = await actions.reorder(["b", "a"])
    })
    expect(saved).toBe(false)
    expect(list.uuids()).toEqual(["a", "b"])
    expect(mockRecord).toHaveBeenCalledWith(
      expect.any(Error),
      "event-checklists/reorder",
    )
  })

  it("writes nothing once the date is away, but the text that was typed", async () => {
    insertOldTask("a", "C-1", 1, "Shoes")
    insertOldTask("b", "C-1", 2, "Water")
    const onText = jest.fn()
    const list = await openList("C-1", true, onText)
    let saved: boolean | undefined
    await list.act(async (actions) => {
      expect(actions.add()).toBeUndefined()
      actions.setChecked("a", true)
      actions.moveUp("b")
      actions.remove("a")
      saved = await actions.reorder(["b", "a"])
    })
    expect(saved).toBe(false)
    expect(list.uuids()).toEqual(["a", "b"])
    expect(list.result.current.items[0]).toMatchObject({ isChecked: false })

    await list.act((actions) => actions.setContent("a", "Shoes and socks"))
    expect(onText).toHaveBeenLastCalledWith("a", true)
    await list.act((actions) =>
      actions.setContent("gone", "Typed on a task that is gone"),
    )
    expect(onText).toHaveBeenLastCalledWith("gone", false)
    expect(list.result.current.items.map(({ content }) => content)).toEqual([
      "Shoes and socks",
      "Water",
    ])
    expect(readTaskRows().size).toBe(2)
    await list.act((actions) => actions.setContent("a", "Shoes, socks"))
    expect(onText).toHaveBeenLastCalledWith("a", true)
    expect(list.result.current.actions.failed).toBe(false)
    expect(mockRecord).not.toHaveBeenCalled()
  })
})
