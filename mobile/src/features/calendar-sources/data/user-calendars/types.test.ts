import type { CalendarForPublic } from "@/api/generated/timeCalendar.schemas"

import {
  calendarOnServer,
  fromCalendarForPublic,
  rowToCalendar,
  type UserCalendar,
} from "./types"

// Pure mappers — no SQLite mock. Token correctness IS the user's identity, so these
// are the load-bearing tests.

const baseCalendar: UserCalendar = {
  id: "700ff-cal-id",
  token: "AdWBldUNaMhQfLjGrsAlN",
  name: "ENSEEIHT — 3A SN",
  schoolName: "ENSEEIHT",
  schoolId: "school-1",
  lastUpdatedAt: new Date("2026-06-14T09:00:00.000Z"),
  createdAt: new Date("2026-06-10T08:00:00.000Z"),
  visible: true,
}

describe("user-calendars mappers", () => {
  it("gives what the server says, with canonical UTC ISO-8601 dates", () => {
    expect(
      calendarOnServer({
        ...baseCalendar,
        lastUpdatedAt: new Date("2026-06-14T11:00:00.000+02:00"),
      }),
    ).toEqual({
      id: baseCalendar.id,
      token: baseCalendar.token,
      name: baseCalendar.name,
      schoolName: "ENSEEIHT",
      schoolId: "school-1",
      lastUpdatedAt: "2026-06-14T09:00:00.000Z",
      createdAt: "2026-06-10T08:00:00.000Z",
    })
  })

  it("maps undefined schoolName/schoolId to null", () => {
    expect(
      calendarOnServer({
        ...baseCalendar,
        schoolName: undefined,
        schoolId: undefined,
      }),
    ).toMatchObject({ schoolName: null, schoolId: null })
  })

  it("maps null schoolName/schoolId to undefined on read", () => {
    const back = rowToCalendar({
      id: "id-2",
      token: "tok-2",
      name: "Personal",
      schoolName: null,
      schoolId: null,
      lastUpdatedAt: "2026-06-14T09:00:00.000Z",
      createdAt: "2026-06-10T08:00:00.000Z",
      visible: false,
    })
    expect(back.schoolName).toBeUndefined()
    expect(back.schoolId).toBeUndefined()
    expect(back.visible).toBe(false)
  })

  it("reads a stored row back with no value change", () => {
    const { visible, ...onServer } = {
      id: "700ff8e0-recovered",
      token: "AdWBldUNaMhQfLjGrsAlN",
      name: "ENSEEIHT — 3A SN",
      schoolName: "ENSEEIHT",
      schoolId: "school-1",
      lastUpdatedAt: "2026-06-14T09:00:00.000Z",
      createdAt: "2026-06-10T08:00:00.000Z",
      visible: false,
    }
    const calendar = rowToCalendar({
      ...onServer,
      visible,
      subscriptionId: "sub-1",
      unavailableSince: null,
    })
    expect(calendar).toMatchObject({ visible: false, subscriptionId: "sub-1" })
    expect(calendarOnServer(calendar)).toEqual(onServer)
  })

  it("maps a CalendarForPublic DTO to the domain type (visible defaults true)", () => {
    const dto: CalendarForPublic = {
      id: "srv-id",
      token: "srv-tok",
      name: "Server calendar",
      schoolName: "ENSEEIHT",
      schoolId: "school-1",
      lastUpdatedAt: "2026-06-14T09:00:00.000Z",
      createdAt: "2026-06-10T08:00:00.000Z",
    }
    const calendar = fromCalendarForPublic(dto)
    expect(calendar.id).toBe("srv-id")
    expect(calendar.token).toBe("srv-tok")
    expect(calendar.name).toBe("Server calendar")
    expect(calendar.schoolName).toBe("ENSEEIHT")
    expect(calendar.schoolId).toBe("school-1")
    expect(calendar.lastUpdatedAt.getTime()).toBe(
      new Date("2026-06-14T09:00:00.000Z").getTime(),
    )
    expect(calendar.createdAt.getTime()).toBe(
      new Date("2026-06-10T08:00:00.000Z").getTime(),
    )
    expect(calendar.visible).toBe(true)
  })

  it("maps a DTO null schoolName and absent schoolId to undefined", () => {
    const dto: CalendarForPublic = {
      id: "srv-id",
      token: "srv-tok",
      name: "Server calendar",
      schoolName: null,
      lastUpdatedAt: "2026-06-14T09:00:00.000Z",
      createdAt: "2026-06-10T08:00:00.000Z",
    }
    const calendar = fromCalendarForPublic(dto)
    expect(calendar.schoolName).toBeUndefined()
    expect(calendar.schoolId).toBeUndefined()
  })
})
