import type { PlannedClassReminder } from "./planner"
import { type ClassReminderPort, reconcileClassReminders } from "./scheduler"

function reminder(id: string): PlannedClassReminder {
  return {
    id,
    kind: "first-class",
    fireAt: new Date("2026-12-14T07:30:00Z"),
    title: "In 30 min · TP",
    body: "Salle 1 · 08:00–10:00",
    target: { kind: "event", uid: "tp" },
  }
}

function fakePort(pending: string[]) {
  const calls: string[] = []
  const port: ClassReminderPort = {
    listScheduledIds: jest.fn(() => Promise.resolve(pending)),
    cancel: jest.fn((id: string) => {
      calls.push(`cancel:${id}`)
      return Promise.resolve()
    }),
    schedule: jest.fn((r: PlannedClassReminder) => {
      calls.push(`schedule:${r.id}`)
      return Promise.resolve()
    }),
    ensureChannel: jest.fn(() => {
      calls.push("channel")
      return Promise.resolve()
    }),
  }
  return { port, calls }
}

describe("reconcileClassReminders", () => {
  it("cancels stale reminders first, then schedules only the new ones", async () => {
    const { port, calls } = fakePort([
      "tc-class-reminder:stale",
      "tc-class-reminder:kept",
    ])
    const result = await reconcileClassReminders(
      [reminder("tc-class-reminder:kept"), reminder("tc-class-reminder:new")],
      port,
    )
    expect(calls).toEqual([
      "cancel:tc-class-reminder:stale",
      "channel",
      "schedule:tc-class-reminder:new",
    ])
    expect(result).toEqual({ cancelled: 1, scheduled: 1 })
  })

  it("an empty plan cancels every pending reminder (opt-out)", async () => {
    const { port, calls } = fakePort([
      "tc-class-reminder:a",
      "tc-class-reminder:b",
    ])
    await reconcileClassReminders([], port)
    expect(calls).toEqual([
      "cancel:tc-class-reminder:a",
      "cancel:tc-class-reminder:b",
    ])
  })

  it("does nothing when the OS already holds the plan", async () => {
    const { port, calls } = fakePort(["tc-class-reminder:a"])
    const result = await reconcileClassReminders(
      [reminder("tc-class-reminder:a")],
      port,
    )
    expect(calls).toEqual([])
    expect(result).toEqual({ cancelled: 0, scheduled: 0 })
  })
})
