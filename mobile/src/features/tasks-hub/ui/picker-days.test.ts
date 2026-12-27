import {
  MAX_PICKER_EVENTS,
  selectPickerEvents,
} from "@/features/tasks-hub/data"
import { dateOnlyEvent, timedEvent } from "@/test-support/tasks-hub-fixtures"

import { formatPickerDay, groupPickerDays } from "./picker-days"

// The quick-add picker's day grouping, fed by the real picker selector.

const ZONE = "Europe/Paris"
// Monday 14 Dec 2026, 10:00 in Paris.
const NOW = new Date("2026-12-14T09:00:00Z")

/** A full timetable: four 1h30 classes every weekday for 30 days. */
function semester(): ReturnType<typeof timedEvent>[] {
  const events = []
  for (let day = 0; day < 30; day += 1) {
    const date = new Date(Date.UTC(2026, 11, 14 + day))
    const weekday = date.getUTCDay()
    if (weekday === 0 || weekday === 6) continue
    for (const hour of [7, 9, 12, 14]) {
      const start = new Date(date.getTime() + hour * 3_600_000)
      events.push(
        timedEvent(
          `c-${day}-${hour}`,
          start.toISOString(),
          new Date(start.getTime() + 5_400_000).toISOString(),
        ),
      )
    }
  }
  return events
}

describe("groupPickerDays", () => {
  it("reaches about three weeks of a full timetable, one section per day", () => {
    const picked = selectPickerEvents(semester(), NOW, ZONE)
    expect(picked).toHaveLength(MAX_PICKER_EVENTS)

    const days = groupPickerDays(picked, NOW, ZONE, "en")
    // Today's 08:00 class already ended at 10:00 Paris: three remain.
    expect(days[0]).toMatchObject({
      key: "2026-12-14",
      label: { kind: "today" },
    })
    expect(days[0]?.data).toHaveLength(3)
    expect(days[1]).toMatchObject({
      key: "2026-12-15",
      label: { kind: "tomorrow" },
    })
    expect(days[2]?.label).toEqual({ kind: "date", text: "Wed 16 Dec" })
    // Weekend days carry no class, so no empty section.
    expect(days.map((d) => d.key)).not.toContain("2026-12-19")
    expect(days.every((d) => d.data.length > 0)).toBe(true)
    // Sorted days, and every event kept exactly once.
    const keys = days.map((d) => d.key)
    expect(keys).toEqual([...keys].sort())
    expect(days.flatMap((d) => d.data)).toEqual(picked)
    // 80 classes reach four weeks out (Monday 11 Jan), past the 40 of old.
    expect(days.at(-1)?.key).toBe("2027-01-11")
  })

  it("adds a pinned class past the cap as the last day", () => {
    const events = semester()
    const pinned = events.at(-1)
    const picked = selectPickerEvents(events, NOW, ZONE, pinned?.id)
    expect(picked).toHaveLength(MAX_PICKER_EVENTS + 1)

    const days = groupPickerDays(picked, NOW, ZONE, "en")
    expect(days.at(-1)).toMatchObject({
      key: "2027-01-12",
      label: { kind: "date", text: "Tue 12 Jan" },
      data: [pinned],
    })
  })

  it("files a class still running since yesterday under Today", () => {
    const overnight = timedEvent(
      "night",
      "2026-12-13T20:00:00Z",
      "2026-12-14T12:00:00Z",
    )
    const [today] = groupPickerDays([overnight], NOW, ZONE, "en")
    expect(today).toMatchObject({ key: "2026-12-14", label: { kind: "today" } })
  })

  it("keeps an all-day event on its floating day in any zone", () => {
    // Stored at 2026-12-15T00:00Z — still the 14th in New York.
    const allDay = dateOnlyEvent("fair", "2026-12-15", "2026-12-16")
    const ny = new Date("2026-12-14T15:00:00Z")
    const [day] = groupPickerDays([allDay], ny, "America/New_York", "en")
    expect(day).toMatchObject({
      key: "2026-12-15",
      label: { kind: "tomorrow" },
    })
  })

  it("is empty for an empty schedule", () => {
    expect(groupPickerDays([], NOW, ZONE, "fr")).toEqual([])
  })
})

it("writes the first of a month with its rank, in French only", () => {
  expect(formatPickerDay("2027-01-01", "fr")).toBe("Ven. 1er janv.")
  expect(formatPickerDay("2027-01-01", "en")).toBe("Fri 1 Jan")
})
