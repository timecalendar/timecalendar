import { EventType } from "modules/fetch/models/event.model"
import {
  areCalendarEventsContentEqual,
  CalendarContentRepository,
} from "./calendar-content.repository"

describe("areCalendarEventsContentEqual", () => {
  const sampleStored = () => [
    {
      uid: "evt-1",
      title: "Algèbre",
      startsAt: "2026-09-01T08:00:00.000Z",
      endsAt: "2026-09-01T10:00:00.000Z",
      location: "B12",
      allDay: false,
      description: "L1",
      teachers: ["DUPONT Marie"],
      tags: [{ name: "TD", color: "#3498db", icon: "school" }],
      type: EventType.TD,
      fields: { canceled: false },
      exportedAt: "2026-09-01T07:00:00.000Z",
      source: { title: "ALG1", location: "B12" },
    },
  ]

  const sampleIncoming = () => [
    {
      uid: "evt-1",
      title: "Algèbre",
      startsAt: new Date("2026-09-01T08:00:00.000Z"),
      endsAt: new Date("2026-09-01T10:00:00.000Z"),
      location: "B12",
      allDay: false,
      description: "L1",
      teachers: ["DUPONT Marie"],
      tags: [{ name: "TD", color: "#3498db", icon: "school" }],
      type: EventType.TD,
      fields: { canceled: false },
      exportedAt: new Date("2026-09-05T12:00:00.000Z"),
      source: { title: "ALG1", location: "B12" },
    },
  ]

  it("returns true when only exportedAt differs", () => {
    expect(
      areCalendarEventsContentEqual(sampleStored(), sampleIncoming()),
    ).toBe(true)
  })

  it("treats omitted keys and undefined values identically to JSON.stringify", () => {
    const stored = sampleStored()
    delete (stored[0] as Record<string, unknown>).source
    const incoming = sampleIncoming()
    incoming[0].source = undefined as never
    expect(areCalendarEventsContentEqual(stored, incoming)).toBe(true)
  })

  it("returns false when a field, array length, order, or extra property changes", () => {
    const mutatedTeachers = sampleIncoming()
    mutatedTeachers[0].teachers = ["DUPONT Marie", "MARTIN Paul"]
    expect(areCalendarEventsContentEqual(sampleStored(), mutatedTeachers)).toBe(
      false,
    )

    const mutatedTag = sampleIncoming()
    mutatedTag[0].tags = [{ name: "TD", color: "#000000", icon: "school" }]
    expect(areCalendarEventsContentEqual(sampleStored(), mutatedTag)).toBe(
      false,
    )

    const mutatedFields = sampleIncoming()
    mutatedFields[0].fields = { canceled: true }
    expect(areCalendarEventsContentEqual(sampleStored(), mutatedFields)).toBe(
      false,
    )

    const removedSource = sampleIncoming()
    removedSource[0].source = undefined as never
    expect(areCalendarEventsContentEqual(sampleStored(), removedSource)).toBe(
      false,
    )

    expect(areCalendarEventsContentEqual(sampleStored(), [])).toBe(false)
    expect(areCalendarEventsContentEqual(null, sampleIncoming())).toBe(false)
  })
})

describe("CalendarContentRepository.saveWithTransaction", () => {
  it("loads prior content exactly once under the pessimistic lock", async () => {
    const previousContent = { id: "content-id", events: [] }
    const queryBuilder = {
      setLock: jest.fn().mockReturnThis(),
      where: jest.fn().mockReturnThis(),
      getOne: jest.fn(async () => previousContent),
    }
    const transactionalRepository = {
      createQueryBuilder: jest.fn(() => queryBuilder),
      save: jest.fn(async (content) => content),
    }
    const manager = {
      getRepository: jest.fn(() => transactionalRepository),
    }
    const repository = {
      manager: {
        transaction: jest.fn(async (work) => work(manager)),
      },
    }
    const inSameTransaction = jest.fn(async () => undefined)

    await new CalendarContentRepository(
      repository as never,
    ).saveWithTransaction("calendar-id", { events: [] }, inSameTransaction)

    expect(queryBuilder.setLock).toHaveBeenCalledTimes(1)
    expect(queryBuilder.setLock).toHaveBeenCalledWith("pessimistic_write")
    expect(queryBuilder.getOne).toHaveBeenCalledTimes(1)
    expect(inSameTransaction).toHaveBeenCalledWith(manager, previousContent)
    expect(transactionalRepository.save).toHaveBeenCalledTimes(1)
  })
})
