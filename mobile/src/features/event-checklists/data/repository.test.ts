/** @jest-environment ./jest/node-environment.js */

import { checklistItems, db } from "@/db"
import {
  clearAppDatabase,
  migrateAppDatabase,
} from "@/test-support/app-database"
import type { NodeExpoDatabase } from "@/test-support/node-expo-sqlite"

import {
  add,
  findByEvent,
  remove,
  reorder,
  setChecked,
  setContent,
} from "./repository"
import { type ChecklistItem, checklistItemToRow } from "./types"

jest.mock("expo-sqlite", () =>
  jest.requireActual<object>("@/test-support/node-expo-sqlite"),
)
jest.unmock("drizzle-orm/expo-sqlite")
jest.unmock("drizzle-orm/expo-sqlite/migrator")

let database: NodeExpoDatabase

beforeAll(async () => {
  database = await migrateAppDatabase()
})

beforeEach(() => {
  clearAppDatabase(database)
})

function makeItem(overrides: Partial<ChecklistItem> = {}): ChecklistItem {
  return {
    uuid: "u-1",
    eventUid: "ev-1",
    content: "Bring the lab coat",
    isChecked: false,
    order: 1,
    createdAt: new Date("2026-06-14T09:00:00.000Z"),
    updatedAt: new Date("2026-06-14T09:00:00.000Z"),
    deletedAt: undefined,
    ...overrides,
  }
}

const seed = (...items: Partial<ChecklistItem>[]) =>
  db
    .insert(checklistItems)
    .values(items.map((item) => checklistItemToRow(makeItem(item))))
    .run()

const uuids = (items: ChecklistItem[]) => items.map(({ uuid }) => uuid)

const orders = () =>
  Object.fromEntries(
    db
      .select()
      .from(checklistItems)
      .all()
      .map(({ uuid, order }) => [uuid, order]),
  )

describe("event-checklists repository", () => {
  it("findByEvent returns the event's items by order, with NO deletedAt filter", async () => {
    seed(
      { uuid: "u-3", order: 3, deletedAt: new Date("2026-06-15T09:00:00Z") },
      { uuid: "u-1", order: 1 },
      { uuid: "u-2", order: 2 },
      { uuid: "u-other", eventUid: "ev-2" },
    )
    const result = await findByEvent("ev-1")
    expect(uuids(result)).toEqual(["u-1", "u-2", "u-3"])
    expect(result[0]?.createdAt).toBeInstanceOf(Date)
  })

  it("add stores an item that reads back the same", async () => {
    await add(makeItem())
    expect(await findByEvent("ev-1")).toEqual([makeItem()])
  })

  it("setContent changes the text and updatedAt of that item only", async () => {
    seed({ uuid: "u-1" }, { uuid: "u-2", order: 2 })
    await setContent("u-1", "Revise chapter 4")
    const [changed, other] = await findByEvent("ev-1")
    expect(changed).toEqual({
      ...makeItem({ content: "Revise chapter 4" }),
      updatedAt: expect.any(Date) as Date,
    })
    expect(changed?.updatedAt).not.toEqual(makeItem().updatedAt)
    expect(other).toEqual(makeItem({ uuid: "u-2", order: 2 }))
  })

  it("setChecked changes the check mark and updatedAt of that item only", async () => {
    seed({ uuid: "u-1" }, { uuid: "u-2", order: 2 })
    await setChecked("u-1", true)
    const [changed, other] = await findByEvent("ev-1")
    expect(changed?.isChecked).toBe(true)
    expect(changed?.updatedAt).not.toEqual(makeItem().updatedAt)
    expect(other).toEqual(makeItem({ uuid: "u-2", order: 2 }))
  })

  it("finds, changes and deletes a legacy whitespace-padded item", async () => {
    seed(
      { uuid: "u-1", eventUid: "  pers-1  " },
      { uuid: "u-2", eventUid: "pers-10" },
    )
    const result = await findByEvent(" pers-1 ")
    expect(uuids(result)).toEqual(["u-1"])
    expect(result[0]?.eventUid).toBe("pers-1")

    await setChecked("u-1", true)
    expect((await findByEvent("pers-1"))[0]?.isChecked).toBe(true)
    await remove("u-1")
    expect(await findByEvent("pers-1")).toEqual([])
    expect(await findByEvent("pers-10")).toHaveLength(1)
  })

  it("reorder numbers the items from 1, in the order given", async () => {
    seed(
      { uuid: "u-a", order: 5 },
      { uuid: "u-b", order: 9 },
      { uuid: "u-c", order: 2 },
    )
    const [c, a, b] = await findByEvent("ev-1")
    await reorder([a!, b!, c!])
    expect(orders()).toEqual({ "u-a": 1, "u-b": 2, "u-c": 3 })
  })

  it("reorder changes nothing when one item fails", async () => {
    seed({ uuid: "u-a", order: 5 }, { uuid: "u-b", order: 9 })
    let updates = 0
    database.onExecute = (source) => {
      if (/^update/iu.test(source) && ++updates === 2)
        throw new Error("disk full")
    }
    await expect(
      reorder([makeItem({ uuid: "u-b" }), makeItem({ uuid: "u-a" })]),
    ).rejects.toThrow("disk full")
    expect(orders()).toEqual({ "u-a": 5, "u-b": 9 })
  })

  it("remove deletes the row itself, not only from the list", async () => {
    seed({ uuid: "u-1" }, { uuid: "u-2" })
    await remove("u-1")
    expect(Object.keys(orders())).toEqual(["u-2"])
  })
})
