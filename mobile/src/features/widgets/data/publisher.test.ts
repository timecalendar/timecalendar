import { createWidgetSnapshotPublisher } from "./publisher"
import type { WidgetSnapshotV1 } from "./snapshot"

const snapshot = (uids: string[], generatedAt = 1): WidgetSnapshotV1 => ({
  version: 1,
  generatedAt,
  locale: "en",
  timeZone: "Europe/Paris",
  events: uids.map((uid) => ({
    uid,
    title: uid,
    location: null,
    startsAt: 10,
    endsAt: 20,
    color: "#E91E63",
    isExam: false,
    pendingTasksCount: 0,
    kind: "synced",
    path: `event-details/${uid}`,
  })),
})

const sentUids = (setSnapshot: jest.Mock) =>
  setSnapshot.mock.calls.map(([json]) =>
    (JSON.parse(json as string) as WidgetSnapshotV1).events.map((e) => e.uid),
  )

describe("createWidgetSnapshotPublisher", () => {
  beforeEach(() => jest.useFakeTimers())
  afterEach(() => jest.useRealTimers())

  it("debounces a burst into one send of the last snapshot", () => {
    const setSnapshot = jest.fn(() => Promise.resolve())
    const publisher = createWidgetSnapshotPublisher(
      { setSnapshot },
      { delayMs: 500 },
    )
    publisher.schedule(snapshot(["a"]))
    publisher.schedule(snapshot(["a", "b"]))
    jest.advanceTimersByTime(499)
    expect(setSnapshot).not.toHaveBeenCalled()
    jest.advanceTimersByTime(1)
    expect(sentUids(setSnapshot)).toEqual([["a", "b"]])
  })

  it("skips a snapshot that draws the same widget, whatever its publication time", () => {
    const setSnapshot = jest.fn(() => Promise.resolve())
    const publisher = createWidgetSnapshotPublisher(
      { setSnapshot },
      { delayMs: 10 },
    )
    publisher.schedule(snapshot(["a"], 1))
    jest.advanceTimersByTime(10)
    publisher.schedule(snapshot(["a"], 2))
    jest.advanceTimersByTime(10)
    publisher.schedule(snapshot(["b"], 3))
    jest.advanceTimersByTime(10)
    expect(sentUids(setSnapshot)).toEqual([["a"], ["b"]])
  })

  it("flushes a pending snapshot immediately and stays quiet afterwards", () => {
    const setSnapshot = jest.fn(() => Promise.resolve())
    const publisher = createWidgetSnapshotPublisher(
      { setSnapshot },
      { delayMs: 10 },
    )
    publisher.flush()
    expect(setSnapshot).not.toHaveBeenCalled()
    publisher.schedule(snapshot(["a"]))
    publisher.flush()
    jest.advanceTimersByTime(10)
    expect(sentUids(setSnapshot)).toEqual([["a"]])
  })

  it("drops a pending snapshot on dispose", () => {
    const setSnapshot = jest.fn(() => Promise.resolve())
    const publisher = createWidgetSnapshotPublisher(
      { setSnapshot },
      { delayMs: 10 },
    )
    publisher.schedule(snapshot(["a"]))
    publisher.dispose()
    jest.advanceTimersByTime(10)
    expect(setSnapshot).not.toHaveBeenCalled()
  })

  it("retries an equal snapshot after a failed send and reports the error", async () => {
    const error = new Error("no app group")
    const setSnapshot = jest
      .fn()
      .mockRejectedValueOnce(error)
      .mockResolvedValue(undefined)
    const onError = jest.fn()
    const publisher = createWidgetSnapshotPublisher(
      { setSnapshot },
      { delayMs: 10, onError },
    )
    publisher.schedule(snapshot(["a"]))
    jest.advanceTimersByTime(10)
    await Promise.resolve()
    await Promise.resolve()
    expect(onError).toHaveBeenCalledWith(error)
    publisher.schedule(snapshot(["a"]))
    jest.advanceTimersByTime(10)
    expect(setSnapshot).toHaveBeenCalledTimes(2)
  })
})
