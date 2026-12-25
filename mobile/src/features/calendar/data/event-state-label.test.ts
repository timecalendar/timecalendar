import i18n from "@/i18n"

import { eventStateLabel } from "./event-state-label"

const t = i18n.getFixedT("fr")
const progress = { completed: 1, total: 3, isComplete: false }

describe("what a tile says after its title", () => {
  it("says that the event repeats, its tasks, both or nothing", () => {
    expect(eventStateLabel(t, undefined, false)).toBeUndefined()
    expect(eventStateLabel(t, undefined, true)).toBe("se répète")
    const tasks = eventStateLabel(t, progress, false)
    expect(tasks).toMatch(/1/)
    expect(eventStateLabel(t, progress, true)).toContain(tasks)
    expect(eventStateLabel(t, progress, true)).toContain("se répète")
  })
})
