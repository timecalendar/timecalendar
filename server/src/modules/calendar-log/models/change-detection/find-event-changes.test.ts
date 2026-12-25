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

  describe("a class whose title is cleaned", () => {
    const none = { oldItems: [], newItems: [], changedItems: [] }
    const written = createEvent("1", "MATH101 TD Gr2", "A1 (30pl.)")
    const cleaned: EventForChangeDetection = {
      ...createEvent("1", "Algèbre", "A1"),
      source: { title: "MATH101 TD Gr2", location: "A1 (30pl.)" },
    }

    it("reports nothing when only our reading changed", () => {
      expect(findEventChanges(referenceDate, [written], [cleaned])).toEqual(
        none,
      )
      // With a new id, the content is compared with its key.
      expect(
        findEventChanges(
          referenceDate,
          [written],
          [{ ...cleaned, uid: "new id" }],
        ),
      ).toEqual(none)
    })

    it("reports nothing for a stored class whose title alone was cleaned", () => {
      const stored = createEvent("1", "Algèbre", "A1 (30pl.)")

      expect(findEventChanges(referenceDate, [stored], [cleaned])).toEqual(none)

      const moved = createEvent("1", "Algèbre", "C3 (30pl.)")

      expect(
        findEventChanges(referenceDate, [moved], [cleaned]).changedItems,
      ).toHaveLength(1)
    })

    it("reports nothing when the school changes a part that is not shown", () => {
      const moreSeats = {
        ...cleaned,
        source: { title: "MATH101 TD Gr2", location: "A1 (40pl.)" },
      }

      expect(findEventChanges(referenceDate, [cleaned], [moreSeats])).toEqual(
        none,
      )
    })

    it("reports a new room, and a class that is cancelled", () => {
      const moved = {
        ...cleaned,
        location: "B2",
        source: { title: "MATH101 TD Gr2", location: "B2 (30pl.)" },
      }
      const canceled = { ...cleaned, fields: { canceled: true } }

      for (const after of [moved, canceled])
        expect(findEventChanges(referenceDate, [cleaned], [after])).toEqual({
          ...none,
          changedItems: [[cleaned, after]],
        })
    })
  })

  describe("a school that gives every class a new id", () => {
    it("reports nothing for ten identical classes", () => {
      const totalEvents = 10
      const baseDate = new Date("2024-01-15T10:00:00Z")
      const endDate = new Date("2024-01-15T11:00:00Z")

      // Create old events
      const oldArray = Array.from({ length: totalEvents }, (_, i) =>
        createEvent(`old-${i}`, "Math Course", "Room 101", baseDate, endDate),
      )

      // Create new events with different UIDs but same content
      const newArray = Array.from({ length: totalEvents }, (_, i) =>
        createEvent(`new-${i}`, "Math Course", "Room 101", baseDate, endDate),
      )

      const result = findEventChanges(referenceDate, oldArray, newArray)

      expect(result.oldItems).toHaveLength(0)
      expect(result.newItems).toHaveLength(0)
      expect(result.changedItems).toHaveLength(0)
    })

    it("reports every class when the contents are different too", () => {
      const totalEvents = 10

      const oldArray = Array.from({ length: totalEvents }, (_, i) =>
        createEvent(`${i}`, `Old Event ${i}`, `Old Location ${i}`),
      )

      const newArray = Array.from({ length: totalEvents }, (_, i) =>
        createEvent(`${i + 100}`, `New Event ${i}`, `New Location ${i}`),
      )

      const result = findEventChanges(referenceDate, oldArray, newArray)

      expect(result.oldItems).toHaveLength(totalEvents)
      expect(result.newItems).toHaveLength(totalEvents)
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

    it("reports one twin more or less", () => {
      const one = [twin("a")]
      const two = [twin("a"), twin("b")]

      expect(findEventChanges(referenceDate, one, two)).toEqual({
        ...nothing,
        newItems: [twin("b")],
      })
      expect(findEventChanges(referenceDate, two, one)).toEqual({
        ...nothing,
        oldItems: [twin("b")],
      })
    })

    it("reports a past class put off to the time of another class", () => {
      const past = createEvent("b", "Lab", "Room 1", new Date("2024-01-08"))

      expect(
        findEventChanges(
          referenceDate,
          [past, twin("a")],
          [twin("a"), twin("b")],
        ),
      ).toEqual({ ...nothing, changedItems: [[past, twin("b")]] })
    })

    describe("of a course with several groups", () => {
      const lab = (uid: string, hour: number) =>
        createEvent(
          uid,
          "Lab",
          "Room 1",
          new Date(Date.UTC(2024, 0, 15, hour)),
          new Date(Date.UTC(2024, 0, 15, hour + 2)),
        )

      const permutations = <T>(items: T[]): T[][] =>
        items.length < 2
          ? [items]
          : items.flatMap((item, i) =>
              permutations(items.filter((_, j) => j !== i)).map((rest) => [
                item,
                ...rest,
              ]),
            )

      const inEveryOrder = (
        before: EventForChangeDetection[],
        after: EventForChangeDetection[],
      ) =>
        permutations(before).flatMap((oldEvents) =>
          permutations(after).map((newEvents) =>
            findEventChanges(referenceDate, oldEvents, newEvents),
          ),
        )

      it("reports a group that moves to the time of another group", () => {
        for (const changes of inEveryOrder(
          [lab("a", 9), lab("b", 9), lab("c", 14)],
          [lab("a", 9), lab("b", 14), lab("c", 14)],
        )) {
          expect(changes).toEqual({
            ...nothing,
            changedItems: [[lab("b", 9), lab("b", 14)]],
          })
        }
      })

      it("reports a move when the group that stays gets a new id", () => {
        for (const changes of inEveryOrder(
          [lab("a", 9), lab("b", 9)],
          [lab("d", 9), lab("b", 14)],
        )) {
          expect(changes).toEqual({
            ...nothing,
            changedItems: [[lab("b", 9), lab("b", 14)]],
          })
        }
      })

      it("reports a move to a time where the other group gets a new id", () => {
        for (const changes of inEveryOrder(
          [lab("a", 9), lab("b", 14)],
          [lab("d", 14), lab("a", 14)],
        )) {
          expect(changes).toEqual({
            ...nothing,
            changedItems: [[lab("a", 9), lab("a", 14)]],
          })
        }
      })

      it("always names the same group when nothing tells them apart", () => {
        for (const changes of inEveryOrder(
          [lab("a", 9), lab("b", 9), lab("c", 9)],
          [lab("d", 9), lab("e", 9)],
        )) {
          expect(changes).toEqual({ ...nothing, oldItems: [lab("a", 9)] })
        }
      })

      it("pairs groups that share one id the same way in every order", () => {
        for (const changes of inEveryOrder(
          [lab("a", 9), lab("a", 11)],
          [lab("a", 14), lab("a", 16)],
        )) {
          expect({
            ...changes,
            changedItems: [...changes.changedItems].sort(
              ([a], [b]) => a.startsAt.getTime() - b.startsAt.getTime(),
            ),
          }).toEqual({
            ...nothing,
            changedItems: [
              [lab("a", 9), lab("a", 14)],
              [lab("a", 11), lab("a", 16)],
            ],
          })
        }
      })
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

  describe("on random timetables, compared with plain counting", () => {
    // Its own notion of content, so that it does not repeat a mistake.
    const contentOf = (event: EventForChangeDetection) =>
      JSON.stringify([
        event.title,
        event.location,
        event.startsAt,
        event.endsAt,
      ])
    const describeAll = (events: EventForChangeDetection[]) =>
      events.map((event) => `${contentOf(event)} ${event.uid}`).sort()

    /** Each occurrence of `events` that `others` does not have. */
    const subtract = (
      events: EventForChangeDetection[],
      others: EventForChangeDetection[],
    ) => {
      const left = others.map(contentOf)
      return events
        .filter((event) => event.startsAt >= referenceDate)
        .map(contentOf)
        .filter((content) => {
          const index = left.indexOf(content)
          if (index !== -1) left.splice(index, 1)
          return index === -1
        })
        .sort()
    }

    /** Few ids and hours, so that twins and shared ids are common. */
    const randomTimetables = (seed: number) => {
      let state = seed
      const random = (max: number) => {
        state = (state * 16_807) % 2_147_483_647
        return state % max
      }
      const ids = 1 + random(9)
      const timetable = () =>
        Array.from({ length: random(9) }, () => {
          const startsAt = new Date(
            referenceDate.getTime() + (random(5) - 1) * 3_600_000,
          )
          const title = `Course ${random(2)}`
          return createEvent(`${random(ids)}`, title, null, startsAt, startsAt)
        })
      const before = timetable()
      const after = [...before.filter(() => random(3) > 0), ...timetable()]
      return { before, after }
    }

    const isUpcoming = ({ startsAt }: EventForChangeDetection) =>
      startsAt >= referenceDate

    it("reports each occurrence lost or gained, in any order of the files", () => {
      for (let seed = 1; seed <= 1_000; seed++) {
        const { before, after } = randomTimetables(seed)
        const summaryOf = (
          oldEvents: EventForChangeDetection[],
          newEvents: EventForChangeDetection[],
        ) => {
          const { oldItems, newItems, changedItems } = findEventChanges(
            referenceDate,
            oldEvents,
            newEvents,
          )
          const removedIds = oldItems.map(({ uid }) => uid)
          return {
            seed,
            lost: [...oldItems, ...changedItems.map(([event]) => event)]
              .filter(isUpcoming)
              .map(contentOf)
              .sort(),
            gained: [...newItems, ...changedItems.map(([, event]) => event)]
              .filter(isUpcoming)
              .map(contentOf)
              .sort(),
            past: [...oldItems, ...newItems].filter((e) => !isUpcoming(e)),
            pastMoves: changedItems.filter((pair) => !pair.some(isUpcoming)),
            movesBetweenIds: changedItems.filter(
              ([from, to]) => from.uid !== to.uid,
            ),
            movesMissed: newItems.filter(({ uid }) => removedIds.includes(uid)),
            told: [oldItems, newItems, ...changedItems].map(describeAll).sort(),
          }
        }

        const summary = summaryOf(before, after)
        expect(summary).toEqual({
          seed,
          lost: subtract(before, after),
          gained: subtract(after, before),
          past: [],
          pastMoves: [],
          movesBetweenIds: [],
          movesMissed: [],
          told: summary.told,
        })
        expect(summaryOf([...before].reverse(), [...after].reverse())).toEqual(
          summary,
        )
      }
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
    it("reports the twins that are gone when all of them get new ids", () => {
      const oldArray = Array.from({ length: 12 }, (_, index) =>
        createEvent(`old-${index}`, "Duplicate", "Same room"),
      )
      const newArray = Array.from({ length: 6 }, (_, index) =>
        createEvent(`unstable-${index}`, "Duplicate", "Same room"),
      )

      const result = findEventChanges(referenceDate, oldArray, newArray)

      expect(result.oldItems).toHaveLength(6)
      expect(result.newItems).toEqual([])
      expect(result.changedItems).toEqual([])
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

    it("reports the exact changes of a large calendar", () => {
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
    })
  })
})
