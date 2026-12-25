import {
  type EventFormValues,
  validateEventForm,
} from "@timecalendar/client-core/events"
import examples from "@timecalendar/client-core/examples/events.json"

import i18n from "@/i18n"

import { buildEventFromForm, initialEventFormValues } from "./values"

// The table of examples that the website passes too (client-core/examples), run on what
// the phone saves and shows.

jest.mock("@/db", () => ({ newId: () => "new-id" }))

type TypedValues = Partial<Record<keyof EventFormValues, string>>

const formOf = ({
  startsAt = "2026-12-15T09:00:00.000Z",
  endsAt = "2026-12-15T10:00:00.000Z",
  ...texts
}: TypedValues): EventFormValues => ({
  title: "Révisions",
  color: "#E91E63",
  location: "",
  description: "",
  ...texts,
  startsAt: new Date(startsAt),
  endsAt: new Date(endsAt),
})

describe("the form of an event on the phone", () => {
  it.each(examples.forms)("reads $name", ({ values, errors, saved }) => {
    const form = formOf(values)
    const found = Object.values(validateEventForm(form))
    expect(found).toEqual(errors)
    for (const error of found)
      for (const lng of ["fr", "en"])
        expect(i18n.exists(`personalEvents.form.error.${error}`, { lng })).toBe(
          true,
        )
    if (!saved) return
    const event = buildEventFromForm(form)
    expect({
      ...event,
      location: event.location ?? null,
      description: event.description ?? null,
    }).toMatchObject({
      uid: "new-id",
      startsAt: form.startsAt,
      endsAt: form.endsAt,
      color: form.color,
      location: null,
      description: null,
      ...saved,
    })
  })

  it.each(examples.longTexts)(
    "keeps a $field of $length characters whole",
    ({ field, length }) => {
      const text = "é".repeat(length)
      const event = buildEventFromForm(formOf({ [field]: text }))
      expect(event).toMatchObject({ [field]: text })
    },
  )

  it.each(examples.newEvents)(
    "starts a new event $name",
    ({ now, zone, startsAt, endsAt }) => {
      expect(
        initialEventFormValues(undefined, { now: new Date(now), zone }),
      ).toEqual({
        title: "",
        startsAt: new Date(startsAt),
        endsAt: new Date(endsAt),
        color: "#E91E63",
        location: "",
        description: "",
      })
    },
  )

  it("opens on what was saved, and empty where nothing was", () => {
    const form = formOf({ description: "Chapitre 1" })
    const now = new Date()
    expect(
      initialEventFormValues(buildEventFromForm(form), { now, zone: "UTC" }),
    ).toEqual(form)
  })
})
