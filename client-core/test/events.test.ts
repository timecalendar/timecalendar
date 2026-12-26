import { describe, expect, it } from "vitest"
import examples from "../examples/events.json"
import * as events from "../src/events"

type TypedValues = Partial<Record<keyof events.EventFormValues, string>>

/** The form of the examples, unless they say otherwise. */
const eventForm = ({
  startsAt = "2026-12-15T09:00:00.000Z",
  endsAt = "2026-12-15T10:00:00.000Z",
  ...texts
}: TypedValues = {}): events.EventFormValues => ({
  title: "Révisions",
  color: "#E91E63",
  location: "Bibliothèque",
  description: "",
  ...texts,
  startsAt: new Date(startsAt),
  endsAt: new Date(endsAt),
})

const errorsOf = (values: events.EventFormValues) =>
  Object.values(events.validateEventForm(values))

describe("the shared rules of an event", () => {
  it.each(examples.forms)("reads $name", ({ values, errors, saved }) => {
    const form = eventForm({ location: "", ...values })
    expect(errorsOf(form)).toEqual(errors)
    if (!saved) return
    const { startsAt, endsAt, color } = form
    expect(events.eventFieldsOf(form)).toEqual({
      time: { startsAt, endsAt },
      color,
      location: null,
      description: null,
      ...saved,
    })
  })

  it.each(examples.longTexts)(
    "keeps a $field of $length characters whole",
    ({ field, length }) => {
      const form = eventForm({ [field]: "é".repeat(length) })
      expect(errorsOf(form)).toEqual([])
      expect(events.eventFieldsOf(form)).toMatchObject({
        [field]: "é".repeat(length),
      })
    },
  )

  it.each(examples.newEvents)(
    "starts a new event $name",
    ({ now, offsetMinutes, startsAt, endsAt }) => {
      const start = events.roundUpToHalfHour(new Date(now), offsetMinutes)
      expect(events.newEventFormValues(start)).toEqual({
        title: "",
        startsAt: new Date(startsAt),
        endsAt: new Date(endsAt),
        color: "#E91E63",
        location: "",
        description: "",
      })
    },
  )

  it.each(examples.startMoves)(
    "moves the start: $name",
    ({ startsAt, endsAt, movedTo, newEndsAt }) => {
      const form = eventForm({ startsAt, endsAt })
      expect(events.withStart(form, new Date(movedTo))).toEqual(
        eventForm({ startsAt: movedTo, endsAt: newEndsAt }),
      )
    },
  )

  it("offers the same colours, in the same order", () => {
    expect(events.EVENT_COLORS).toEqual(examples.colors)
  })

  it.each(examples.changes)(
    "asks before losing $name: $isDirty",
    ({ typed, isDirty }) => {
      expect(events.isEventFormDirty(eventForm(typed), eventForm())).toBe(
        isDirty,
      )
    },
  )
})

describe("the form of an event that exists", () => {
  it.each(examples.changes)("saves only $name", ({ typed, saved }) => {
    const changed = events.changedEventFields(eventForm(typed), eventForm())
    expect(Object.keys(changed)).toEqual(saved)
  })

  it("empties a place, and gives the start with the end", () => {
    const typed = { location: " ", endsAt: "2026-12-15T11:00:00.000Z" }
    expect(events.changedEventFields(eventForm(typed), eventForm())).toEqual({
      location: null,
      time: {
        startsAt: new Date("2026-12-15T09:00:00.000Z"),
        endsAt: new Date("2026-12-15T11:00:00.000Z"),
      },
    })
  })

  it("saves what was typed over the event, unless the event has all of it", () => {
    const opened = eventForm()
    const [title, location] = ["Oral", " Salle 2 "]
    const [first, now] = [eventForm({ title }), eventForm({ title, location })]
    const typed = eventForm({ title, location })
    const save = { title: "Oral", location: "Salle 2" }
    expect(events.changesToSave(typed, { known: first, opened })).toEqual(save)
    expect(events.changesToSave(typed, { known: now, opened })).toEqual({})
    const spaces = eventForm({ title: `${opened.title} ` })
    expect(events.changesToSave(spaces, { known: now, opened })).toEqual({})
    const both = eventForm({ title: `${opened.title} `, location })
    expect(events.changesToSave(both, { known: now, opened })).toEqual({})
  })

  it("shows what was saved", () => {
    const form = eventForm({ location: "", description: "Chapitre 1" })
    expect(events.eventFormValuesOf(events.eventFieldsOf(form))).toEqual(form)
  })

  it("starts on the date that is open, and not on the first one of its series", () => {
    const practiceOn = (day: number) => ({
      startsAt: new Date(Date.UTC(2026, 9, day, 16, 30)),
      endsAt: new Date(Date.UTC(2026, 9, day, 18)),
    })
    const texts = { title: "Basket", color: "#E91E63" }
    const event = {
      ...texts,
      id: "basket",
      time: practiceOn(8),
      location: null,
      description: null,
      repeat: {
        from: "2026-10-08",
        shift: 0,
        every: 1,
        unit: "week",
        weekdays: null,
        until: "2026-10-29",
        zone: "Europe/Paris",
      },
    }
    const [shown] = events.datesBetween(
      { events: [event], marks: [] },
      { from: new Date("2026-10-22"), to: new Date("2026-10-23") },
      events.intlClock,
    )
    if (!shown) throw new Error("A date was expected")
    expect(events.dateFormValuesOf(shown)).toEqual({
      ...texts,
      ...practiceOn(22),
      location: "",
      description: "",
    })
    // @ts-expect-error the record of a series has the day of its first date
    events.eventFormValuesOf(event)
  })

  it("refuses a date that is not one", () => {
    for (const field of ["startsAt", "endsAt"])
      expect(events.validateEventForm(eventForm({ [field]: "" }))).toEqual({
        range: "endBeforeStart",
      })
  })
})
