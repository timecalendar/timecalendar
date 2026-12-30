import { calendarEvents, personalEvents } from "./schema"

const mockAddDatabaseChangeListener = jest.fn()
const mockRemove = jest.fn()

jest.mock("expo-sqlite", () => ({
  addDatabaseChangeListener: (cb: (event: { tableName: string }) => void) =>
    mockAddDatabaseChangeListener(cb),
}))

const { subscribeToTableChanges, trackTableChanges } =
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  require("./table-changes") as typeof import("./table-changes")

function fire(tableName: string): void {
  const cb = mockAddDatabaseChangeListener.mock.calls.at(-1)?.[0] as (event: {
    tableName: string
  }) => void
  cb({ tableName })
}

function tick(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0))
}

let unsubscribe = () => {}
afterEach(() => unsubscribe())

beforeEach(() => {
  mockAddDatabaseChangeListener.mockReset()
  mockRemove.mockReset()
  mockAddDatabaseChangeListener.mockReturnValue({ remove: mockRemove })
})

describe("subscribeToTableChanges", () => {
  it("collapses a burst on observed tables into one trailing call", async () => {
    const listener = jest.fn()
    unsubscribe = subscribeToTableChanges(
      [calendarEvents, personalEvents],
      listener,
    )
    expect(mockAddDatabaseChangeListener).toHaveBeenCalledTimes(1)

    for (let i = 0; i < 10; i += 1) fire("calendar_events")
    fire("personal_events")
    expect(listener).not.toHaveBeenCalled()
    await tick()
    expect(listener).toHaveBeenCalledTimes(1)

    fire("personal_events")
    await tick()
    expect(listener).toHaveBeenCalledTimes(2)
  })

  it("ignores other tables", async () => {
    const listener = jest.fn()
    unsubscribe = subscribeToTableChanges([calendarEvents], listener)
    fire("activity_logs")
    await tick()
    expect(listener).not.toHaveBeenCalled()
  })

  it("cancels a pending call and removes the native listener on unsubscribe", async () => {
    const listener = jest.fn()
    unsubscribe = subscribeToTableChanges([calendarEvents], listener)
    fire("calendar_events")
    unsubscribe()
    await tick()
    expect(listener).not.toHaveBeenCalled()
    expect(mockRemove).toHaveBeenCalledTimes(1)
    unsubscribe()
    expect(mockRemove).toHaveBeenCalledTimes(1)
  })
  it("listens once to the database, and tells everyone in the same task", async () => {
    const told: string[] = []
    const leave = [
      subscribeToTableChanges([calendarEvents], () => {
        told.push("classes")
        void Promise.resolve().then(() => told.push("after the first"))
      }),
      subscribeToTableChanges([personalEvents], () => told.push("events")),
      subscribeToTableChanges([calendarEvents, personalEvents], () =>
        told.push("both"),
      ),
    ]
    unsubscribe = () => leave.forEach((off) => off())
    expect(mockAddDatabaseChangeListener).toHaveBeenCalledTimes(1)

    fire("calendar_events")
    fire("personal_events")
    await tick()
    expect(told).toEqual(["classes", "both", "events", "after the first"])
  })

  it("tells the others when one of them fails or leaves", async () => {
    jest.useFakeTimers()
    const last = jest.fn()
    const gone = jest.fn()
    const leave = [
      subscribeToTableChanges([calendarEvents], () => {
        leave[1]?.()
        throw new Error("cannot read")
      }),
      subscribeToTableChanges([calendarEvents], gone),
      subscribeToTableChanges([calendarEvents], last),
    ]
    unsubscribe = () => leave.forEach((off) => off())

    fire("calendar_events")
    expect(() => jest.runAllTimers()).toThrow("cannot read")
    jest.useRealTimers()
    expect(gone).not.toHaveBeenCalled()
    expect(last).toHaveBeenCalledTimes(1)
  })

  it("schedules only one timer across a thousand-row burst without clearTimeout churn", async () => {
    const setSpy = jest.spyOn(globalThis, "setTimeout")
    const clearSpy = jest.spyOn(globalThis, "clearTimeout")
    const listener = jest.fn()
    unsubscribe = subscribeToTableChanges([calendarEvents], listener)

    for (let i = 0; i < 1000; i += 1) fire("calendar_events")
    expect(setSpy).toHaveBeenCalledTimes(1)
    expect(clearSpy).not.toHaveBeenCalled()

    setSpy.mockRestore()
    clearSpy.mockRestore()
    await tick()
    expect(listener).toHaveBeenCalledTimes(1)
  })

  it("notifies a subscriber that joins mid-burst if another write follows", async () => {
    const first = jest.fn()
    const late = jest.fn()
    const off1 = subscribeToTableChanges([calendarEvents], first)
    fire("calendar_events")
    const off2 = subscribeToTableChanges([calendarEvents], late)
    fire("calendar_events")
    unsubscribe = () => {
      off1()
      off2()
    }
    await tick()
    expect(first).toHaveBeenCalledTimes(1)
    expect(late).toHaveBeenCalledTimes(1)
  })
})

describe("trackTableChanges", () => {
  it("grows with each event, before anyone is told", () => {
    const revision = trackTableChanges([calendarEvents])
    const before = revision()
    fire("calendar_events")
    fire("personal_events")
    expect(revision()).toBe(before + 1)
    for (let i = 0; i < 99; i += 1) fire("calendar_events")
    expect(revision()).toBe(before + 100)
  })
})
