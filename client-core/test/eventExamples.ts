import { describe, expect, it } from "vitest"
import examples from "../examples/events.json"
import type { EventFormValues } from "../src/events"

type TypedValues = Partial<Record<keyof EventFormValues, string>>
type Saved = {
  title: string
  color: string
  startsAt: Date
  endsAt: Date
  location?: string | null | undefined
  description?: string | null | undefined
}

/** One copy of the rules: the package's, or the phone's. */
export type EventRules = {
  errorsOf: (values: EventFormValues) => string[]
  savedBy: (values: EventFormValues) => Saved
  newEvent: (now: Date, zone: string, offsetMinutes: number) => EventFormValues
  withStart: (values: EventFormValues, startsAt: Date) => EventFormValues
  isDirty: (values: EventFormValues, initial: EventFormValues) => boolean
  /** The first one is the colour of a new event. */
  colors: readonly { hex: string; name: string }[]
}

/** The form of the examples, unless they say otherwise. */
export const eventForm = ({
  startsAt = "2026-12-15T09:00:00.000Z",
  endsAt = "2026-12-15T10:00:00.000Z",
  ...texts
}: TypedValues = {}): EventFormValues => ({
  title: "Révisions",
  color: "#E91E63",
  location: "Bibliothèque",
  description: "",
  ...texts,
  startsAt: new Date(startsAt),
  endsAt: new Date(endsAt),
})

/** Runs the whole table of examples (examples/events.json) on one copy. */
export function describeEventExamples(name: string, rules: EventRules) {
  describe(name, () => {
    it.each(examples.forms)("reads $name", ({ values, errors, saved }) => {
      const form = eventForm({ location: "", ...values })
      expect(rules.errorsOf(form)).toEqual(errors)
      if (!saved) return
      const { startsAt, endsAt, color } = form
      const { location, description, ...others } = rules.savedBy(form)
      expect({
        ...others,
        location: location ?? null,
        description: description ?? null,
      }).toMatchObject({
        startsAt,
        endsAt,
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
        expect(rules.errorsOf(form)).toEqual([])
        expect(rules.savedBy(form)).toMatchObject({
          [field]: "é".repeat(length),
        })
      },
    )

    it.each(examples.newEvents)(
      "starts a new event $name",
      ({ now, zone, offsetMinutes, startsAt, endsAt }) => {
        expect(rules.newEvent(new Date(now), zone, offsetMinutes)).toEqual({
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
        expect(rules.withStart(form, new Date(movedTo))).toEqual(
          eventForm({ startsAt: movedTo, endsAt: newEndsAt }),
        )
      },
    )

    it("offers the same colours, in the same order", () => {
      expect(rules.colors).toEqual(examples.colors)
    })

    it.each(examples.changes)(
      "asks before losing $name: $isDirty",
      ({ typed, isDirty }) => {
        expect(rules.isDirty(eventForm(typed), eventForm())).toBe(isDirty)
      },
    )
  })
}
