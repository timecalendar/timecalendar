import { describe, expect, it, vi } from "vitest"
import examples from "../examples/events.json"
import * as events from "../src/events"
import {
  describeEventExamples,
  eventForm,
  type EventRules,
} from "./eventExamples"

describeEventExamples("the shared rules of an event", {
  errorsOf: (values) => Object.values(events.validateEventForm(values)),
  savedBy: (values) => {
    const { time, ...fields } = events.eventFieldsOf(values)
    return { ...fields, ...time }
  },
  newEvent: (now, _zone, offsetMinutes) =>
    events.newEventFormValues(events.roundUpToHalfHour(now, offsetMinutes)),
  withStart: events.withStart,
  isDirty: events.isEventFormDirty,
  colors: events.EVENT_COLORS,
})

// The phone keeps its own copy of these rules for now, in the files that
// ci-build-deploy.yml lists: a change there runs this test.
const PHONE = "../../mobile/src/features/personal-events"
type Values = events.EventFormValues
const build = await vi.importActual<{
  buildEventFromForm: EventRules["savedBy"]
}>(`${PHONE}/form/build.ts`)
const defaults = await vi.importActual<{
  DEFAULT_DURATION_MS: number
  initialEventFormValues: (
    existing: undefined,
    options: { now: Date; zone: string; color: string },
  ) => Values
  withStart: EventRules["withStart"]
  isEventFormDirty: EventRules["isDirty"]
}>(`${PHONE}/form/defaults.ts`)
const validate = await vi.importActual<{
  validateEventForm: (values: Values) => {
    valid: boolean
    errors: { title?: string; range?: string }
  }
}>(`${PHONE}/form/validate.ts`)
const swatches = await vi.importActual<{
  SWATCH_PRESETS: readonly string[]
  DEFAULT_SWATCH: string
  SWATCH_NAME_KEYS: Record<string, string>
}>(`${PHONE}/ui/color-swatch-presets.ts`)

const lastPart = (key: string) => key.split(".").at(-1)!

describeEventExamples("the phone's rules of an event", {
  errorsOf: (values) => {
    const { valid, errors } = validate.validateEventForm(values)
    const found = Object.values(errors).map(lastPart)
    expect(valid).toBe(found.length === 0)
    return found
  },
  savedBy: build.buildEventFromForm,
  newEvent: (now, zone) =>
    defaults.initialEventFormValues(undefined, {
      now,
      zone,
      color: swatches.DEFAULT_SWATCH,
    }),
  withStart: defaults.withStart,
  isDirty: defaults.isEventFormDirty,
  colors: swatches.SWATCH_PRESETS.map((hex) => ({
    hex,
    name: lastPart(swatches.SWATCH_NAME_KEYS[hex]!),
  })),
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

  it("shows what was saved", () => {
    const form = eventForm({ location: "", description: "Chapitre 1" })
    expect(events.eventFormValuesOf(events.eventFieldsOf(form))).toEqual(form)
  })

  it("refuses a date that is not one", () => {
    for (const field of ["startsAt", "endsAt"])
      expect(events.validateEventForm(eventForm({ [field]: "" }))).toEqual({
        range: "endBeforeStart",
      })
  })
})
