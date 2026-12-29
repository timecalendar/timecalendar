import { rowToChecklistItem } from "./types"

type ChecklistRow = Parameters<typeof rowToChecklistItem>[0]

const row: ChecklistRow = {
  uuid: "11111111-1111-4111-8111-111111111111",
  eventUid: "ev-1",
  content: "Bring the lab coat",
  isChecked: true,
  createdAt: "2026-06-14T09:00:00.000Z",
  updatedAt: "2026-06-15T10:30:00.000Z",
  deletedAt: null,
}

describe("rowToChecklistItem", () => {
  it("parses a row, with its place in its list", () => {
    expect(rowToChecklistItem(row, 2)).toEqual({
      uuid: "11111111-1111-4111-8111-111111111111",
      eventUid: "ev-1",
      content: "Bring the lab coat",
      isChecked: true,
      order: 2,
      createdAt: new Date("2026-06-14T09:00:00.000Z"),
      updatedAt: new Date("2026-06-15T10:30:00.000Z"),
      deletedAt: undefined,
    })
  })

  it("gives no date for a date that is null", () => {
    expect(
      rowToChecklistItem({ ...row, createdAt: null, updatedAt: null }, 1),
    ).toMatchObject({ createdAt: undefined, updatedAt: undefined })
  })

  it("keeps the date of deletion that a task of the old app can have", () => {
    const deleted = { ...row, deletedAt: "2026-06-16T08:00:00.000Z" }
    expect(rowToChecklistItem(deleted, 1).deletedAt).toEqual(
      new Date("2026-06-16T08:00:00.000Z"),
    )
  })

  it("takes away the blanks around the id of an event of the old app", () => {
    expect(rowToChecklistItem({ ...row, eventUid: " ev-1 " }, 1).eventUid).toBe(
      "ev-1",
    )
  })
})
