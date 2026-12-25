import { rowToEvent } from "./types"

const row = {
  uid: "uid-1",
  title: "Lecture",
  color: "#E91E63",
  startsAt: "2026-06-14T09:00:00.000Z",
  endsAt: "2026-06-14T10:30:00.000Z",
  exportedAt: "2026-06-14T08:00:00.000Z",
  location: "Room 12",
  description: "Bring laptop",
}

describe("personal-events mapper", () => {
  it("reads a row, with its dates as Date", () => {
    expect(rowToEvent(row)).toEqual({
      ...row,
      startsAt: new Date(row.startsAt),
      endsAt: new Date(row.endsAt),
      exportedAt: new Date(row.exportedAt),
    })
  })

  it("maps null location/description to undefined", () => {
    const back = rowToEvent({ ...row, location: null, description: null })
    expect(back.location).toBeUndefined()
    expect(back.description).toBeUndefined()
  })
})
