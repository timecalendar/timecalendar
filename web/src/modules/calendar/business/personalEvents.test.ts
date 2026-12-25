import { describe, expect, it } from "vitest"
import type { PersonalEventRow } from "../store/workspaceRows"
import { makeEventData } from "../testing/workspace"
import type { WorkspaceEvent } from "../types"
import { inOrder, splitEvents, storedEvents } from "./eventDates"
import {
  eventFieldsOfRow,
  newEventStart,
  toPersonalWorkspaceEvent,
} from "./personalEvents"
import { searchEvents } from "./searchEvents"

const row = (overrides: Partial<PersonalEventRow> = {}): PersonalEventRow => ({
  id: "event-1",
  title: "Révisions",
  color: "#4CAF50",
  time: { start: "2026-12-14T09:00:00.000Z", end: "2026-12-14T10:00:00.000Z" },
  ...overrides,
})
const shown = (overrides?: Partial<PersonalEventRow>) =>
  toPersonalWorkspaceEvent(row(overrides), "Événements personnels")

const courses: WorkspaceEvent[] = [
  { hour: "08", uid: "a" },
  { hour: "11", uid: "b" },
].map(({ hour, uid }) => ({
  ...makeEventData({
    uid,
    start: `2026-12-14T${hour}:00:00.000Z`,
    end: `2026-12-14T${hour}:30:00.000Z`,
  }),
  key: uid,
  calendarId: "l3",
  calendarName: "L3",
  calendarColor: "#3B82F6",
}))

describe("the student's own events on the timetable", () => {
  it("take their place among the classes, by start", () => {
    const { once } = splitEvents(storedEvents([row()]), "Perso")
    const events = inOrder(courses, once)
    expect(events.map(({ key }) => key)).toEqual(["a", "personal:event-1", "b"])
  })

  it("are exams when the title says so, like on the phone", () => {
    expect(shown().type).toBe("personal")
    expect(shown({ title: "Partiel de maths" }).type).toBe("exam")
  })

  it.each([
    ["forced", "Révisions", "exam"],
    ["dismissed", "Partiel de maths", "personal"],
    [null, "Partiel de maths", "exam"],
    [null, "Révisions", "personal"],
  ] as const)(
    "follow their mark before the title: %s, %s",
    (exam, title, type) => {
      const event = shown({ exam, title })
      expect(event.type).toBe(type)
      // It would open the menu of the marks, which the website does not offer here.
      expect(event).not.toHaveProperty("examResolution")
    },
  )

  it("are found by title and place", () => {
    const events = [...courses, shown({ location: "Bibliothèque" })]
    for (const query of ["révi", "biblio"])
      expect(
        searchEvents(events, query, new Date("2026-12-14T07:00:00Z")),
      ).toMatchObject([{ personalId: "event-1" }])
  })

  it("open in the form with a missing text as null", () => {
    expect(eventFieldsOfRow(row())).toEqual({
      title: "Révisions",
      color: "#4CAF50",
      time: {
        startsAt: new Date("2026-12-14T09:00:00.000Z"),
        endsAt: new Date("2026-12-14T10:00:00.000Z"),
      },
      location: null,
      description: null,
    })
  })
})

describe("newEventStart", () => {
  const now = new Date(2026, 11, 14, 14, 37)

  it("is the next half hour today, and 9:00 on another day", () => {
    expect(newEventStart(new Date(2026, 11, 14), now)).toEqual(
      new Date(2026, 11, 14, 15, 0),
    )
    expect(newEventStart(new Date(2026, 11, 16), now)).toEqual(
      new Date(2026, 11, 16, 9, 0),
    )
  })
})
