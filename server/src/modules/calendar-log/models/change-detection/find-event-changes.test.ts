import { findEventChanges, EventForChangeDetection } from "./find-event-changes"

const createEvent = (
  uid: string,
  title: string,
  location: string | null = null,
  startsAt: Date = new Date("2024-01-15T10:00:00Z"),
  endsAt: Date = new Date("2024-01-15T11:00:00Z"),
): EventForChangeDetection => ({
  uid,
  title,
  location,
  startsAt,
  endsAt,
})

describe("findEventChanges", () => {
  const referenceDate = new Date("2024-01-10T00:00:00Z")

  describe("nominal cases", () => {
    it("should identify new, removed, and changed events in a single operation", () => {
      const oldArray = [
        createEvent("1", "Unchanged Event"),
        createEvent("2", "Event to Change", "Old Location"),
        createEvent("3", "Event to Remove"),
      ]
      const newArray = [
        createEvent("1", "Unchanged Event"),
        createEvent("2", "Event to Change", "New Location"), // Changed
        createEvent("4", "New Event"), // New
      ]

      const result = findEventChanges(referenceDate, oldArray, newArray)

      expect(result.oldItems).toHaveLength(1)
      expect(result.oldItems[0].uid).toBe("3")

      expect(result.newItems).toHaveLength(1)
      expect(result.newItems[0].uid).toBe("4")

      expect(result.changedItems).toHaveLength(1)
      expect(result.changedItems[0][0].uid).toBe("2")
      expect(result.changedItems[0][0].location).toBe("Old Location")
      expect(result.changedItems[0][1].location).toBe("New Location")
    })

    it("should return empty changes when arrays are identical", () => {
      const events = [createEvent("1", "Event 1"), createEvent("2", "Event 2")]

      const result = findEventChanges(referenceDate, events, events)

      expect(result.oldItems).toHaveLength(0)
      expect(result.newItems).toHaveLength(0)
      expect(result.changedItems).toHaveLength(0)
    })

    it("should handle completely different arrays", () => {
      const oldArray = [
        createEvent("1", "Old Event 1"),
        createEvent("2", "Old Event 2"),
      ]
      const newArray = [
        createEvent("3", "New Event 1"),
        createEvent("4", "New Event 2"),
      ]

      const result = findEventChanges(referenceDate, oldArray, newArray)

      expect(result.oldItems).toHaveLength(2)
      expect(result.oldItems.map((e) => e.uid)).toEqual(["1", "2"])

      expect(result.newItems).toHaveLength(2)
      expect(result.newItems.map((e) => e.uid)).toEqual(["3", "4"])

      expect(result.changedItems).toHaveLength(0)
    })
  })

  describe("bad ICal implementation detection and recovery", () => {
    it("should detect bad ICal implementation and retry with content comparison", () => {
      // Create 10 events to meet the threshold
      const totalEvents = 10
      const baseDate = new Date("2024-01-15T10:00:00Z")
      const endDate = new Date("2024-01-15T11:00:00Z")

      // Create old events
      const oldArray = Array.from({ length: totalEvents }, (_, i) =>
        createEvent(`old-${i}`, "Math Course", "Room 101", baseDate, endDate),
      )

      // Create new events with different UIDs but same content (simulating bad ICal)
      const newArray = Array.from({ length: totalEvents }, (_, i) =>
        createEvent(`new-${i}`, "Math Course", "Room 101", baseDate, endDate),
      )

      const result = findEventChanges(referenceDate, oldArray, newArray)

      // Should return empty changes after detecting bad implementation
      expect(result.oldItems).toHaveLength(0)
      expect(result.newItems).toHaveLength(0)
      expect(result.changedItems).toHaveLength(0)
    })

    it("should not trigger bad ICal detection when events are genuinely different", () => {
      const totalEvents = 10

      const oldArray = Array.from({ length: totalEvents }, (_, i) =>
        createEvent(`${i}`, `Old Event ${i}`, `Old Location ${i}`),
      )

      const newArray = Array.from({ length: totalEvents }, (_, i) =>
        createEvent(`${i + 100}`, `New Event ${i}`, `New Location ${i}`),
      )

      const result = findEventChanges(referenceDate, oldArray, newArray)

      // Should process normally without bad ICal detection
      expect(result.oldItems).toHaveLength(totalEvents)
      expect(result.newItems).toHaveLength(totalEvents)
      expect(result.changedItems).toHaveLength(0)
    })

    it("should detect bad ICal when many events appear as both new and removed with same content", () => {
      const baseDate = new Date("2024-01-15T10:00:00Z")
      const endDate = new Date("2024-01-15T11:00:00Z")

      // Create 12 total events to ensure we meet the threshold
      // Threshold = max(5, ceil(12/2)) = max(5, 6) = 6
      // We'll have 8 events that appear as both new and old (with same content but different UIDs)
      const oldArray = Array.from({ length: 8 }, (_, i) =>
        createEvent(`old-${i}`, "Math Course", "Room 101", baseDate, endDate),
      )

      const newArray = Array.from({ length: 8 }, (_, i) =>
        createEvent(`new-${i}`, "Math Course", "Room 101", baseDate, endDate),
      )

      const result = findEventChanges(referenceDate, oldArray, newArray)

      // Should detect bad ICal and return empty changes
      expect(result.oldItems).toHaveLength(0)
      expect(result.newItems).toHaveLength(0)
      expect(result.changedItems).toHaveLength(0)
    })
  })

  describe("ids that do not follow the classes", () => {
    const day = (n: number, hour = 10) =>
      new Date(Date.UTC(2024, 0, 15 + n, hour))
    const lecture = (uid: string, n: number, room = "Room 1") =>
      createEvent(uid, "Maths", room, day(n), day(n, 12))
    const nothing = { oldItems: [], newItems: [], changedItems: [] }

    it("reports nothing when a single class gets a new id", () => {
      expect(
        findEventChanges(referenceDate, [lecture("a", 0)], [lecture("b", 0)]),
      ).toEqual(nothing)
    })

    it("reports nothing late in the semester, when most classes are past", () => {
      const semester = (prefix: string) =>
        Array.from({ length: 60 }, (_, i) => lecture(`${prefix}-${i}`, i - 55))

      expect(
        findEventChanges(day(0, 0), semester("old"), semester("new")),
      ).toEqual(nothing)
    })

    it("reports nothing when two classes exchange their ids", () => {
      expect(
        findEventChanges(
          referenceDate,
          [lecture("a", 0), lecture("b", 1)],
          [lecture("b", 0), lecture("a", 1)],
        ),
      ).toEqual(nothing)
    })

    it("reports only the removed class when its id goes to the next one", () => {
      const removed = lecture("1", 0)

      expect(
        findEventChanges(
          referenceDate,
          [removed, lecture("2", 7), lecture("3", 14)],
          [lecture("1", 7), lecture("2", 14)],
        ),
      ).toEqual({ ...nothing, oldItems: [removed] })
    })

    it("reports only the class that moved when all the others get new ids", () => {
      const before = lecture("kept", 2)
      const after = lecture("kept", 3)

      expect(
        findEventChanges(
          referenceDate,
          [lecture("a", 0), lecture("b", 1), before],
          [lecture("c", 0), lecture("d", 1), after],
        ),
      ).toEqual({ ...nothing, changedItems: [[before, after]] })
    })

    it("reports a class that moves and gets a new id as removed and added", () => {
      const before = lecture("a", 0)
      const after = lecture("b", 1)

      expect(findEventChanges(referenceDate, [before], [after])).toEqual({
        ...nothing,
        oldItems: [before],
        newItems: [after],
      })
    })

    it("still reports a past class put off to a later day", () => {
      const before = lecture("a", -10)
      const after = lecture("a", 0)

      expect(findEventChanges(referenceDate, [before], [after])).toEqual({
        ...nothing,
        changedItems: [[before, after]],
      })
    })

    it("ignores a past class whose id goes to a class already known", () => {
      expect(
        findEventChanges(
          referenceDate,
          [lecture("a", -10), lecture("b", 0)],
          [lecture("a", 0)],
        ),
      ).toEqual(nothing)
    })
  })

  describe("twins", () => {
    const twin = (uid: string) => createEvent(uid, "Lab", "Room 1")
    const nothing = { oldItems: [], newItems: [], changedItems: [] }

    it("reports nothing when twins get new ids", () => {
      expect(
        findEventChanges(
          referenceDate,
          [twin("a"), twin("b")],
          [twin("c"), twin("d")],
        ),
      ).toEqual(nothing)
    })

    it("reports nothing when a twin appears or disappears", () => {
      const one = [twin("a")]
      const two = [twin("a"), twin("b")]

      expect(findEventChanges(referenceDate, one, two)).toEqual(nothing)
      expect(findEventChanges(referenceDate, two, one)).toEqual(nothing)
    })

    it("reports nothing when a past class gives its id to a new twin", () => {
      const past = createEvent("b", "Lab", "Room 1", new Date("2024-01-08"))

      expect(
        findEventChanges(
          referenceDate,
          [past, twin("a")],
          [twin("a"), twin("b")],
        ),
      ).toEqual(nothing)
    })

    it.each(["a", "b"])("follows twin %s when it changes room", (uid) => {
      const old = [twin("a"), twin("b")]
      const moved = createEvent(uid, "Lab", "Room 2")
      const updated = old.map((event) => (event.uid === uid ? moved : event))

      for (const order of [updated, [...updated].reverse()]) {
        expect(findEventChanges(referenceDate, old, order)).toEqual({
          ...nothing,
          changedItems: [[twin(uid), moved]],
        })
      }
    })

    it("tells apart two classes with the same title and time in two rooms", () => {
      const group = (uid: string, room: string) =>
        createEvent(uid, "English", room)
      const moved = group("b", "Room 3")

      expect(
        findEventChanges(
          referenceDate,
          [group("a", "Room 1"), group("b", "Room 2")],
          [group("a", "Room 1"), moved],
        ),
      ).toEqual({
        ...nothing,
        changedItems: [[group("b", "Room 2"), moved]],
      })
    })

    it("pairs classes that share one id, one with one", () => {
      const first = createEvent("shared", "Lab", "Room 1")
      const second = createEvent("shared", "Lab", "Room 2")
      const moved = createEvent("shared", "Lab", "Room 3")

      expect(
        findEventChanges(referenceDate, [first, second], [first, moved]),
      ).toEqual({ ...nothing, changedItems: [[second, moved]] })
    })
  })

  describe("integration with past event filtering", () => {
    it("should filter out past events from all change types", () => {
      const pastDate = new Date("2024-01-05T10:00:00Z") // Before reference date
      const futureDate = new Date("2024-01-15T10:00:00Z") // After reference date

      const oldArray = [
        createEvent("1", "Past Event", null, pastDate),
        createEvent("2", "Future Event", null, futureDate),
        createEvent("3", "Future Changed Event", "Old Location", futureDate),
      ]

      const newArray = [
        createEvent("1", "Past Event Modified", null, pastDate), // Past - should be ignored
        createEvent("4", "New Future Event", null, futureDate), // New future event
        createEvent("3", "Future Changed Event", "New Location", futureDate), // Changed future event
      ]

      const result = findEventChanges(referenceDate, oldArray, newArray)

      expect(result.oldItems).toHaveLength(1)
      expect(result.oldItems[0].uid).toBe("2") // Only future removed event

      expect(result.newItems).toHaveLength(1)
      expect(result.newItems[0].uid).toBe("4") // Only future new event

      expect(result.changedItems).toHaveLength(1)
      expect(result.changedItems[0][0].uid).toBe("3") // Only future changed event
    })
  })

  describe("complex realistic scenarios", () => {
    it("preserves duplicate-content fallback semantics", () => {
      const oldArray = Array.from({ length: 12 }, (_, index) =>
        createEvent(`old-${index}`, "Duplicate", "Same room"),
      )
      const newArray = Array.from({ length: 6 }, (_, index) =>
        createEvent(`unstable-${index}`, "Duplicate", "Same room"),
      )

      expect(findEventChanges(referenceDate, oldArray, newArray)).toEqual({
        oldItems: [],
        newItems: [],
        changedItems: [],
      })
    })

    it("does not scan either large event array with Array.find", () => {
      const oldArray = Array.from({ length: 2_000 }, (_, index) =>
        createEvent(`old-${index}`, `Course ${index}`, `Room ${index}`),
      )
      const newArray = oldArray.map((event, index) => ({
        ...event,
        uid: `unstable-${index}`,
      }))
      const failOnFind = () => {
        throw new Error("quadratic array scan")
      }
      Object.defineProperty(oldArray, "find", { value: failOnFind })
      Object.defineProperty(newArray, "find", { value: failOnFind })

      expect(findEventChanges(referenceDate, oldArray, newArray)).toEqual({
        oldItems: [],
        newItems: [],
        changedItems: [],
      })
    })

    it("should handle a typical calendar sync scenario", () => {
      const oldArray = [
        createEvent("meeting-1", "Team Meeting", "Conference Room A"),
        createEvent("lunch-1", "Lunch with Client", "Restaurant"),
        createEvent("review-1", "Code Review", null),
        createEvent("training-1", "Security Training", "Training Room"),
      ]

      const newArray = [
        createEvent("meeting-1", "Team Meeting", "Conference Room B"), // Location changed
        createEvent("lunch-1", "Lunch with Client", "Restaurant"), // Unchanged
        // review-1 removed
        createEvent("training-1", "Security Training", "Training Room"), // Unchanged
        createEvent("standup-1", "Daily Standup", "Virtual"), // New event
        createEvent("demo-1", "Product Demo", "Main Hall"), // New event
      ]

      const result = findEventChanges(referenceDate, oldArray, newArray)

      expect(result.oldItems).toHaveLength(1)
      expect(result.oldItems[0].uid).toBe("review-1")

      expect(result.newItems).toHaveLength(2)
      expect(result.newItems.map((e) => e.uid)).toEqual(["standup-1", "demo-1"])

      expect(result.changedItems).toHaveLength(1)
      expect(result.changedItems[0][0].uid).toBe("meeting-1")
      expect(result.changedItems[0][0].location).toBe("Conference Room A")
      expect(result.changedItems[0][1].location).toBe("Conference Room B")
    })

    it("should handle large calendar with no bad ICal detection", () => {
      const totalEvents = 100
      const changedEvents = 5
      const newEvents = 10
      const removedEvents = 3

      // Create base events
      const baseEvents = Array.from({ length: totalEvents }, (_, i) =>
        createEvent(`event-${i}`, `Event ${i}`, `Location ${i}`),
      )

      // Create old array (remove some events that will be "removed")
      const oldArray = [
        ...baseEvents,
        ...Array.from({ length: removedEvents }, (_, i) =>
          createEvent(`removed-${i}`, `Removed Event ${i}`, null),
        ),
      ]

      // Create new array with changes
      const newArray = [
        // Keep most events unchanged
        ...baseEvents.slice(0, totalEvents - changedEvents),
        // Change some events
        ...Array.from({ length: changedEvents }, (_, i) => {
          const originalIndex = totalEvents - changedEvents + i
          return createEvent(
            `event-${originalIndex}`,
            `Modified Event ${originalIndex}`,
            `New Location ${originalIndex}`,
          )
        }),
        // Add new events
        ...Array.from({ length: newEvents }, (_, i) =>
          createEvent(`new-${i}`, `New Event ${i}`, `New Location ${i}`),
        ),
      ]

      const result = findEventChanges(referenceDate, oldArray, newArray)

      expect(result.oldItems).toHaveLength(removedEvents)
      expect(result.newItems).toHaveLength(newEvents)
      expect(result.changedItems).toHaveLength(changedEvents)

      // Verify no bad ICal detection was triggered
      expect(
        result.newItems.length +
          result.oldItems.length +
          result.changedItems.length,
      ).toBeGreaterThan(0)
    })
  })
})
