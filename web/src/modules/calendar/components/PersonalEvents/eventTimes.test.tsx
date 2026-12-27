import { fireEvent, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import type { EventFormValues } from "@timecalendar/client-core/events"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { renderWithProviders } from "@/test/render"
import {
  PersonalEventFormSheet,
  type PersonalEventFormSheetProps,
} from "./PersonalEventFormSheet"

// When an event starts and ends, as the form shows it: one date while it ends the
// same day, and two once it does not.

vi.setConfig({ testTimeout: 20_000 })

const WRONG = "La fin doit être après le début."
const MISSING = "Indiquez une date et une heure."

const save = vi.fn((_: EventFormValues) => Promise.resolve())
const close = vi.fn()

const formOf = (
  startsAt: Date,
  endsAt: Date,
  props: Partial<PersonalEventFormSheetProps> = {},
) => (
  <PersonalEventFormSheet
    open
    mode="edit"
    event={{
      title: "Garde",
      startsAt,
      endsAt,
      color: "#E91E63",
      location: "",
      description: "",
    }}
    onSubmit={save}
    onClose={close}
    {...props}
  />
)
const open = (startsAt: Date, endsAt: Date) =>
  renderWithProviders(formOf(startsAt, endsAt))

const field = (label: string) => screen.getByLabelText<HTMLInputElement>(label)
const set = (label: string, value: string) =>
  fireEvent.change(field(label), { target: { value } })
const click = (name: string) =>
  userEvent.click(screen.getByRole("button", { name }))

const LABELS = [
  "Date de début",
  "Heure de début",
  "Date de fin",
  "Heure de fin",
]
/** What the fields hold, without a second date when there is none. */
const shown = () =>
  LABELS.flatMap(
    (label) => screen.queryByLabelText<HTMLInputElement>(label)?.value ?? [],
  ).join(" ")

const saved = async () => {
  await click("Enregistrer")
  await waitFor(() => expect(save).toHaveBeenCalled())
  const { startsAt, endsAt } = save.mock.calls[0]![0]
  return [startsAt, endsAt]
}
const at = (month: number, day: number, hours: number, minutes = 0) =>
  new Date(2026, month - 1, day, hours, minutes)

beforeEach(() => {
  vi.stubEnv("TZ", "Europe/Paris")
  vi.clearAllMocks()
})
afterEach(() => {
  vi.unstubAllEnvs()
})

describe("an event that ends the same day", () => {
  it("has one date, with short names on screen and whole ones read aloud", () => {
    open(at(10, 15, 18, 30), at(10, 15, 20))
    expect(shown()).toBe("2026-10-15 18:30 20:00")
    for (const [name, short] of [
      ["Date de début", "Date"],
      ["Heure de début", "Début"],
      ["Heure de fin", "Fin"],
    ] as const) {
      expect(field(name)).toHaveAccessibleName(name)
      expect(field(name).labels![0]).toHaveTextContent(short)
    }
    expect(field("Date de début")).toHaveAccessibleDescription(/15 oct. 2026$/)
  })

  it("ends the next day at the same hour with a second date, and gets its own end back", async () => {
    open(at(10, 15, 18, 30), at(10, 15, 20))
    await click("Finit un autre jour")
    expect(shown()).toBe("2026-10-15 18:30 2026-10-16 20:00")
    await click("Finit le même jour")
    expect(shown()).toBe("2026-10-15 18:30 20:00")
    // Nothing changed: it closes without a question.
    await click("Annuler")
    expect(close).toHaveBeenCalled()
  })

  it("keeps its hours on another day typed by hand", async () => {
    open(at(10, 15, 18, 30), at(10, 15, 20))
    await userEvent.clear(field("Date de début"))
    await userEvent.type(field("Date de début"), "2026-11-02")
    expect(shown()).toBe("2026-11-02 18:30 20:00")
    expect(await saved()).toEqual([at(11, 2, 18, 30), at(11, 2, 20)])
  })

  it("takes a second date by itself over midnight, and only then", async () => {
    open(at(10, 15, 22), at(10, 15, 23))
    set("Heure de début", "23:30")
    expect(shown()).toBe("2026-10-15 23:30 2026-10-16 00:30")
    set("Heure de début", "22:30")
    expect(shown()).toBe("2026-10-15 22:30 23:30")
    set("Heure de début", "23:00")
    expect(await saved()).toEqual([at(10, 15, 23), at(10, 16, 0)])
  })

  it("is refused with an end before its start, until it ends another day", async () => {
    open(at(10, 15, 22), at(10, 15, 23))
    set("Heure de fin", "02:00")
    await click("Enregistrer")
    expect(await screen.findByText(WRONG)).toBeVisible()
    expect(field("Heure de fin")).toBeInvalid()
    expect(field("Heure de fin")).toHaveFocus()
    expect(field("Heure de fin")).toHaveAccessibleDescription(WRONG)
    expect(field("Heure de début")).toBeValid()
    expect(save).not.toHaveBeenCalled()

    await click("Finit un autre jour")
    expect(shown()).toBe("2026-10-15 22:00 2026-10-16 02:00")
    await waitFor(() => expect(screen.queryByText(WRONG)).toBeNull())
    expect(await saved()).toEqual([at(10, 15, 22), at(10, 16, 2)])
  })

  it("keeps one date when its end is wrong and its day changes", async () => {
    open(at(10, 15, 18), at(10, 15, 20))
    set("Heure de fin", "17:00")
    set("Date de début", "2026-10-20")
    expect(shown()).toBe("2026-10-20 18:00 17:00")
    set("Heure de début", "16:00")
    expect(await saved()).toEqual([at(10, 20, 16), at(10, 20, 17)])
  })

  it("keeps one date when its day changes while its end is incomplete", async () => {
    open(at(10, 15, 18), at(10, 15, 20))
    set("Heure de fin", "")
    set("Date de début", "2026-10-20")
    set("Heure de fin", "19:00")
    expect(shown()).toBe("2026-10-20 18:00 19:00")
    expect(await saved()).toEqual([at(10, 20, 18), at(10, 20, 19)])
  })

  it("stays wrong while a right hour is typed digit by digit, then is right", async () => {
    open(at(10, 16, 18), at(10, 16, 19))
    set("Heure de fin", "17:00")
    set("Heure de début", "01:00")
    set("Heure de début", "16:00")
    expect(shown()).toBe("2026-10-16 16:00 17:00")
    expect(await saved()).toEqual([at(10, 16, 16), at(10, 16, 17)])
  })

  it("keeps the date of the end picked while the hour of the start is missing", async () => {
    open(at(10, 16, 18), at(10, 16, 19))
    set("Heure de début", "")
    set("Date de début", "2026-10-19")
    expect(shown()).toBe("2026-10-19  19:00")
    await click("Finit un autre jour")
    expect(shown()).toBe("2026-10-19  2026-10-20 19:00")
    set("Heure de début", "18:00")
    expect(await saved()).toEqual([at(10, 19, 18), at(10, 20, 19)])
  })

  it("keeps its new duration once a field was left", async () => {
    open(at(10, 16, 18), at(10, 16, 19))
    set("Heure de début", "")
    await userEvent.click(field("Heure de fin"))
    set("Heure de fin", "22:00")
    await userEvent.click(field("Heure de début"))
    set("Heure de début", "20:00")
    expect(shown()).toBe("2026-10-16 20:00 22:00")
    await userEvent.click(field("Lieu"))
    set("Heure de début", "21:00")
    expect(shown()).toBe("2026-10-16 21:00 23:00")
    expect(await saved()).toEqual([at(10, 16, 21), at(10, 16, 23)])
  })

  it("is refused without the hour of its start, and keeps its end", async () => {
    open(at(10, 16, 18), at(10, 16, 19))
    await userEvent.click(field("Heure de début"))
    set("Heure de début", "")
    await click("Enregistrer")
    expect(await screen.findByText(MISSING)).toBeVisible()
    expect(save).not.toHaveBeenCalled()
    expect(field("Heure de fin")).toHaveValue("19:00")
  })

  it("asks for a date that exists, once, and points at it", async () => {
    open(at(10, 15, 18), at(10, 15, 20))
    // What a browser gives for 31 February.
    set("Date de début", "")
    set("Heure de fin", "")
    await click("Enregistrer")
    expect(await screen.findAllByText(MISSING)).toHaveLength(1)
    expect(field("Date de début")).toHaveFocus()
    expect(field("Date de début")).toHaveAccessibleDescription(MISSING)
    expect(field("Heure de fin")).toHaveAccessibleDescription(MISSING)
    // The hour that was typed stays.
    expect(shown()).toBe(" 18:00 ")
    set("Date de début", "2026-02-28")
    set("Heure de fin", "20:00")
    expect(await saved()).toEqual([at(2, 28, 18), at(2, 28, 20)])
  })
})

describe("a save that is refused", () => {
  it.each([
    ["Heure de fin", "18:30", WRONG, "Heure de fin"],
    ["Heure de début", "", MISSING, "Date de début"],
  ])(
    "goes to the title first, then to a wrong time (%s)",
    async (label, hour, message, firstWrong) => {
      open(at(10, 15, 18, 30), at(10, 15, 20))
      set("Titre", "")
      set(label, hour)
      await click("Enregistrer")
      expect(await screen.findByText("Un titre est requis.")).toBeVisible()
      expect(screen.getByText(message)).toBeVisible()
      expect(field("Titre")).toHaveFocus()

      set("Titre", "Garde")
      await click("Enregistrer")
      await waitFor(() => expect(field(firstWrong)).toHaveFocus())
      expect(save).not.toHaveBeenCalled()
    },
  )
})

describe("an event that ends another day", () => {
  it("opens with two dates, and moves with its start", async () => {
    open(at(10, 16, 18), at(10, 18, 16))
    expect(shown()).toBe("2026-10-16 18:00 2026-10-18 16:00")
    expect(field("Date de fin").labels![0]).toHaveTextContent("Date de fin")
    set("Date de début", "2026-10-30")
    expect(shown()).toBe("2026-10-30 18:00 2026-11-01 16:00")
    set("Date de fin", "2026-11-02")
    expect(await saved()).toEqual([at(10, 30, 18), at(11, 2, 16)])
  })

  it("keeps the hour of its end the same day, and says at once that it is wrong", async () => {
    open(at(10, 16, 18), at(10, 18, 16))
    await click("Finit le même jour")
    expect(shown()).toBe("2026-10-16 18:00 16:00")
    expect(await screen.findByText(WRONG)).toBeVisible()
    await click("Enregistrer")
    await waitFor(() => expect(field("Heure de fin")).toHaveFocus())
    expect(save).not.toHaveBeenCalled()
    set("Heure de fin", "19:00")
    await waitFor(() => expect(screen.queryByText(WRONG)).toBeNull())
    expect(await saved()).toEqual([at(10, 16, 18), at(10, 16, 19)])
  })

  it("keeps its second date while the day of the start is typed in it", async () => {
    open(at(10, 16, 18), at(10, 18, 19))
    set("Date de fin", "2026-10-16")
    expect(shown()).toBe("2026-10-16 18:00 2026-10-16 19:00")
    await click("Finit le même jour")
    expect(shown()).toBe("2026-10-16 18:00 19:00")
    expect(screen.queryByText(WRONG)).toBeNull()
  })

  it("points at its second date when that is before the start", async () => {
    open(at(10, 16, 18), at(10, 18, 16))
    set("Date de fin", "2026-10-14")
    await click("Enregistrer")
    expect(await screen.findByText(WRONG)).toBeVisible()
    await waitFor(() => expect(field("Date de fin")).toHaveFocus())
    expect(field("Date de fin")).toBeInvalid()
    expect(save).not.toHaveBeenCalled()
  })

  it("keeps a second date that is wrong when its start moves before it", async () => {
    open(at(10, 16, 18), at(10, 18, 16))
    set("Date de fin", "2026-10-16")
    set("Date de début", "2026-10-15")
    expect(shown()).toBe("2026-10-15 18:00 2026-10-16 16:00")
    expect(await saved()).toEqual([at(10, 15, 18), at(10, 16, 16)])
  })

  it("says at once that its end is wrong when an empty second date closes", async () => {
    open(at(10, 16, 18), at(10, 18, 16))
    set("Date de fin", "")
    await click("Finit le même jour")
    expect(shown()).toBe("2026-10-16 18:00 16:00")
    expect(await screen.findByText(WRONG)).toBeVisible()
  })

  it("closes its second date while the day of its start is missing", async () => {
    open(at(10, 16, 18), at(10, 18, 19))
    set("Date de début", "")
    await click("Finit le même jour")
    expect(shown()).toBe(" 18:00 19:00")
    await click("Enregistrer")
    expect(await screen.findByText(MISSING)).toBeVisible()
    expect(save).not.toHaveBeenCalled()
  })

  // What a browser gives for a year being typed, and for a date emptied.
  it.each(["0202-10-16", ""])(
    "ends the same day once the start, half typed as « %s », is whole again",
    async (halfTyped) => {
      open(at(10, 16, 18), at(10, 18, 19))
      set("Date de début", halfTyped)
      await click("Finit le même jour")
      set("Date de début", "2026-10-16")
      expect(shown()).toBe("2026-10-16 18:00 19:00")
      expect(await saved()).toEqual([at(10, 16, 18), at(10, 16, 19)])
    },
  )

  it("ends on the new day of a start that was half typed", async () => {
    open(at(10, 16, 18), at(10, 18, 19))
    set("Date de début", "0202-10-16")
    await click("Finit le même jour")
    set("Heure de fin", "20:00")
    set("Date de début", "2026-10-20")
    expect(shown()).toBe("2026-10-20 18:00 20:00")
    expect(await saved()).toEqual([at(10, 20, 18), at(10, 20, 20)])
  })

  it("gets its own end back when its second date opens again at once", async () => {
    open(at(10, 16, 18), at(10, 18, 16))
    await click("Finit le même jour")
    await click("Finit un autre jour")
    expect(shown()).toBe("2026-10-16 18:00 2026-10-18 16:00")
    await click("Annuler")
    expect(close).toHaveBeenCalled()
  })

  it("is no longer wrong once a new start is before its end", async () => {
    open(at(10, 16, 18), at(10, 17, 16))
    await click("Finit le même jour")
    expect(await screen.findByText(WRONG)).toBeVisible()
    set("Heure de début", "")
    expect(await screen.findByText(MISSING)).toBeVisible()
    set("Heure de début", "15:00")
    await waitFor(() => expect(screen.queryByText(MISSING)).toBeNull())
    expect(screen.queryByText(WRONG)).toBeNull()
    expect(field("Heure de début")).toBeValid()
    expect(field("Heure de fin")).toBeValid()
    expect(await saved()).toEqual([at(10, 16, 15), at(10, 16, 16)])
  })
})

// 29 March 2026 skips from 02:00 to 03:00 in Paris, and 25 October 2026 has the
// hour from 02:00 to 03:00 twice.
describe("the change of hour", () => {
  it("ends an hour later when March skips the hour of the end", async () => {
    open(at(3, 28, 1), at(3, 28, 2, 30))
    await click("Finit un autre jour")
    expect(shown()).toBe("2026-03-28 01:00 2026-03-29 03:30")
    await click("Finit le même jour")
    expect(shown()).toBe("2026-03-28 01:00 02:30")
    expect(await saved()).toEqual([at(3, 28, 1), at(3, 28, 2, 30)])
  })

  it("keeps the second of two same hours that a move of the start gives", async () => {
    open(at(10, 24, 1, 30), at(10, 24, 3, 45))
    set("Date de début", "2026-10-25")
    expect(shown()).toBe("2026-10-25 01:30 02:45")
    await click("Finit un autre jour")
    await click("Finit le même jour")
    expect(shown()).toBe("2026-10-25 01:30 02:45")
    expect(await saved()).toEqual([
      new Date("2026-10-24T23:30:00Z"),
      new Date("2026-10-25T01:45:00Z"),
    ])
  })

  it("keeps the second of two same hours when nothing is typed", async () => {
    const startsAt = new Date("2026-10-25T00:30:00Z")
    const endsAt = new Date("2026-10-25T01:45:00Z")
    open(startsAt, endsAt)
    expect(shown()).toBe("2026-10-25 02:30 02:45")
    await click("Finit un autre jour")
    expect(shown()).toBe("2026-10-25 02:30 2026-10-26 02:45")
    await click("Finit le même jour")
    expect(await saved()).toEqual([startsAt, endsAt])
  })

  it("keeps the length of a night that moves to the change", () => {
    open(at(10, 17, 23), at(10, 18, 7))
    set("Date de début", "2026-10-24")
    expect(shown()).toBe("2026-10-24 23:00 2026-10-25 06:00")
  })

  it("gives its hour back to an event that only passed by the night that skips it", async () => {
    const [startsAt, endsAt] = [at(3, 22, 2, 15), at(3, 22, 3, 45)]
    const { rerender } = open(startsAt, endsAt)
    set("Titre", "Relève")
    // Moved elsewhere, then back.
    rerender(formOf(at(3, 29, 3, 15), at(3, 29, 3, 45)))
    expect(shown()).toBe("2026-03-29 03:15 03:45")
    rerender(formOf(startsAt, endsAt))
    expect(shown()).toBe("2026-03-22 02:15 03:45")
    expect(await saved()).toEqual([startsAt, endsAt])
  })
})

it("asks which dates its time is for once a time changes, and not at each letter", async () => {
  const isOnlyThisDate = vi.fn(() => true)
  const form = formOf(at(10, 15, 18), at(10, 15, 20), { isOnlyThisDate })
  renderWithProviders(form)
  const before = isOnlyThisDate.mock.calls.length
  await userEvent.type(field("Titre"), " de nuit")
  await userEvent.type(field("Lieu"), "Accueil")
  expect(field("Titre")).toHaveValue("Garde de nuit")
  expect(isOnlyThisDate).toHaveBeenCalledTimes(before)
  set("Heure de début", "19:00")
  expect(isOnlyThisDate.mock.calls.length).toBeGreaterThan(before)
})
