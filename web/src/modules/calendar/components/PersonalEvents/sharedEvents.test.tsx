import { fireEvent, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import {
  EVENT_COLORS,
  newEventFormValues,
  type EventFields,
  type EventFormValues,
} from "@timecalendar/client-core/events"
import examples from "@timecalendar/client-core/examples/events.json"
import { startOfDay } from "date-fns"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { renderWithProviders } from "@/test/render"
import { newEventStart } from "../../business/personalEvents"
import { useWorkspaceStore, workspaceActions } from "../../store/calendarStore"
import { seriesContentOf } from "../../store/seriesEdits"
import { questionTakesAnswers } from "../../testing/seriesScreen"
import { openTestWorkspace } from "../../testing/workspace"
import { PersonalEventEditor } from "./PersonalEventEditor"

// The table of examples of the package, run on the website's form: typed in,
// saved, then read back from the store.

const MESSAGES: Record<string, string> = {
  titleRequired: "Un titre est requis.",
  endBeforeStart: "La fin doit être après le début.",
}
const LABELS = { title: "Titre", location: "Lieu", description: "Notes" }
type Text = keyof typeof LABELS

const DEFAULTS = {
  startsAt: "2026-12-15T09:00:00.000Z",
  endsAt: "2026-12-15T10:00:00.000Z",
}
const field = (name: Text) =>
  screen.getByRole("textbox", { name: LABELS[name] })
// Found once the confirmation has closed over the form.
const save = async () =>
  userEvent.click(await screen.findByRole("button", { name: "Enregistrer" }))
const events = () => useWorkspaceStore.getState().personalEvents

const openForm = (initial: EventFormValues, event: string | null = null) => {
  const onClose = vi.fn()
  const seen =
    event === null
      ? null
      : { event, isOnce: true, shownAt: initial.startsAt, name: null }
  renderWithProviders(
    <PersonalEventEditor
      form={{ open: true, seen, initial, session: 1 }}
      repeatOffer={null}
      onClose={onClose}
      onPlaced={vi.fn()}
    />,
  )
  return onClose
}
const type = (values: Partial<Record<Text, string>>) => {
  for (const [name, value] of Object.entries(values))
    fireEvent.change(field(name as Text), { target: { value } })
}

beforeEach(async () => {
  await openTestWorkspace()
})
afterEach(() => vi.restoreAllMocks())

// Each example draws the whole form, which is slow on a busy machine.
vi.setConfig({ testTimeout: 20_000 })

describe("the website's form, on the examples shared with the phone", () => {
  it.each(examples.forms)("reads $name", async ({ values, errors, saved }) => {
    const { startsAt, endsAt, color, ...texts } = { ...DEFAULTS, ...values }
    const start = newEventFormValues(new Date(startsAt))
    openForm({
      ...start,
      endsAt: new Date(endsAt),
      color: color ?? start.color,
    })
    type(texts)
    await save()
    if (errors.length > 0) {
      for (const error of errors)
        expect(await screen.findByText(MESSAGES[error]!)).toBeVisible()
      expect(document.querySelectorAll("p.Mui-error")).toHaveLength(
        errors.length,
      )
      expect(events()).toEqual([])
      return
    }
    await waitFor(() => expect(events()).toHaveLength(1))
    const { location, description, ...row } = events()[0]!
    expect({
      ...row,
      location: location ?? null,
      description: description ?? null,
    }).toMatchObject({
      time: { start: startsAt, end: endsAt },
      color: color ?? start.color,
      location: null,
      description: null,
      ...saved,
    })
  })

  it.each(examples.longTexts)(
    "keeps a $field of $length characters whole",
    async ({ field: name, length }) => {
      const text = "é".repeat(length)
      openForm(newEventFormValues(new Date(DEFAULTS.startsAt)))
      type({ title: "Révisions", [name]: text })
      await save()
      await waitFor(() => expect(events()).toMatchObject([{ [name]: text }]))
    },
  )

  it.each(examples.newEvents)(
    "starts a new event $name",
    ({ now, offsetMinutes, startsAt, endsAt }) => {
      const date = new Date(now)
      vi.spyOn(date, "getTimezoneOffset").mockReturnValue(-offsetMinutes)
      expect(
        newEventFormValues(newEventStart(startOfDay(date), date)),
      ).toMatchObject({
        startsAt: new Date(startsAt),
        endsAt: new Date(endsAt),
        color: "#E91E63",
      })
    },
  )

  it("offers the same colours, in the same order", () => {
    openForm(newEventFormValues(new Date(DEFAULTS.startsAt)))
    const names = screen
      .getByRole("radiogroup", { name: "Couleur" })
      .querySelectorAll("button")
    expect([...names].map((swatch) => swatch.ariaLabel)).toEqual([
      "Rose",
      "Violet",
      "Indigo",
      "Bleu clair",
      "Sarcelle",
      "Vert",
      "Orange",
      "Marron",
    ])
    expect(EVENT_COLORS).toEqual(examples.colors)
  })

  it.each(examples.changes)(
    "after $name: asks before closing ($isDirty), saves $saved",
    async ({ typed, isDirty, saved }) => {
      const { startsAt, endsAt, color, ...texts } = {
        color: undefined,
        ...typed,
      }
      const before: EventFields = {
        title: "Révisions",
        color: "#E91E63",
        time: {
          startsAt: new Date(DEFAULTS.startsAt),
          endsAt: new Date(DEFAULTS.endsAt),
        },
        location: "Bibliothèque",
        description: null,
      }
      const added = await workspaceActions.addPersonalEvent(before)
      const onClose = openForm(
        {
          ...before,
          ...before.time,
          location: "Bibliothèque",
          description: "",
        },
        added!.value,
      )
      type(texts)
      if (color)
        await userEvent.click(screen.getByRole("radio", { name: "Vert" }))
      for (const [label, value] of [
        ["Heure de début", startsAt],
        ["Heure de fin", endsAt],
      ] as const) {
        if (!value) continue
        const time = new Date(value).toTimeString().slice(0, 5)
        fireEvent.change(screen.getByLabelText(label), {
          target: { value: time },
        })
      }

      await userEvent.click(screen.getByRole("button", { name: "Annuler" }))
      expect(
        screen.queryAllByText("Abandonner les modifications ?"),
      ).toHaveLength(isDirty ? 1 : 0)
      if (!isDirty) return expect(onClose).toHaveBeenCalled()

      await userEvent.click(
        screen.getByRole("button", { name: "Continuer la modification" }),
      )
      // Another tab changes everything: only what was typed here is saved.
      const elsewhere: EventFields = {
        title: "Cinéma",
        color: "#795548",
        time: {
          startsAt: new Date("2027-01-01T09:00:00.000Z"),
          endsAt: new Date("2027-01-01T10:00:00.000Z"),
        },
        location: "Ailleurs",
        description: "Tarif réduit",
      }
      await workspaceActions.changePersonalEvent(added!.value, elsewhere)
      await questionTakesAnswers()
      await save()
      await waitFor(() => expect(onClose).toHaveBeenCalled())
      const [after] = seriesContentOf(useWorkspaceStore.getState()).events
      expect(
        Object.keys(elsewhere).filter(
          (name) =>
            JSON.stringify(after?.[name as keyof EventFields]) !==
            JSON.stringify(elsewhere[name as keyof EventFields]),
        ),
      ).toEqual(saved)
    },
  )
})
