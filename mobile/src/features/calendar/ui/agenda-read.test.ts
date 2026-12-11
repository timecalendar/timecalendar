import type { CalendarEvent } from "@/features/calendar/data"

import { type AgendaRead, shownAgendaRead } from "./agenda-read"

const held: AgendaRead = {
  events: [{ id: "held" } as CalendarEvent],
  window: { fromDay: "2026-06-09", toDay: "2026-07-31" },
}
const pending: AgendaRead = {
  events: [],
  window: { fromDay: "2026-05-26", toDay: "2026-07-31" },
}

describe("shownAgendaRead", () => {
  it("shows the live read once it has settled", () => {
    expect(shownAgendaRead(pending, true, held)).toBe(pending)
  })

  it("holds the days on screen while a grown window's read is pending", () => {
    expect(shownAgendaRead(pending, false, held)).toBe(held)
  })

  it("shows the pending read when nothing is held", () => {
    expect(shownAgendaRead(pending, false, null)).toBe(pending)
  })

  it("drops held days the window no longer covers", () => {
    const moved: AgendaRead = {
      events: [],
      window: { fromDay: "2026-06-10", toDay: "2026-08-01" },
    }
    expect(shownAgendaRead(moved, false, held)).toBe(moved)
  })
})
