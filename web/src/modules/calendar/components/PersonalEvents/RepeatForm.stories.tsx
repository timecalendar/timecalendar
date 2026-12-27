import type { Meta, StoryObj } from "@storybook/react-vite"
import {
  intlClock,
  readRepeatForm,
  type SeriesContent,
} from "@timecalendar/client-core/events"
import { expect, fn, screen, userEvent, waitFor, within } from "storybook/test"
import {
  PersonalEventFormSheet,
  type PersonalEventFormSheetProps,
} from "./PersonalEventFormSheet"
import * as screens from "./Repeat/screens"
import type { EventRepeating } from "./useFormRepeat"

const basket = {
  title: "Basket",
  startsAt: new Date(2026, 9, 15, 18, 30),
  endsAt: new Date(2026, 9, 15, 20, 0),
  color: "#e91e63",
  location: "",
  description: "",
}

const zone = new Intl.DateTimeFormat().resolvedOptions().timeZone

/** What the form reads, on an event that is stored or on a new one. */
const repeatingWith = (
  content: SeriesContent = { events: [], marks: [], tasks: [] },
): EventRepeating => {
  const [event] = content.events
  const open = event ? { event: event.id, day: "2026-10-15" } : null
  return {
    screens,
    isOffered: true,
    lastClass: "2027-01-22",
    read: (form, repeat) =>
      readRepeatForm({ content, open, form, repeat, zone, clock: intlClock }),
  }
}

const everyThursday: SeriesContent = {
  events: [
    {
      id: "basket",
      title: basket.title,
      color: basket.color,
      location: null,
      description: null,
      time: { startsAt: basket.startsAt, endsAt: basket.endsAt },
      partOf: null,
      repeat: {
        from: "2026-10-15",
        zone,
        every: 1,
        unit: "week",
        weekdays: null,
        until: null,
        shift: 0,
      },
    },
  ],
  marks: [],
  tasks: [],
}

const meta = {
  title: "Calendar/PersonalEvents/Repeat",
  component: PersonalEventFormSheet,
  args: {
    open: true,
    mode: "new",
    event: basket,
    repeating: repeatingWith(),
    onSubmit: fn<PersonalEventFormSheetProps["onSubmit"]>(() =>
      Promise.resolve(),
    ),
    onClose: fn(),
  },
  parameters: {
    layout: "fullscreen",
    docs: { story: { inline: false, iframeHeight: 860 } },
  },
} satisfies Meta<typeof PersonalEventFormSheet>

export default meta
type Story = StoryObj<typeof meta>

const phone = { viewport: { value: "phone", isRotated: false } }
const smallPhone = { viewport: { value: "smallPhone", isRotated: false } }

/** Once it has slid in: a phone has it at the bottom. */
const sheetIsIn = async () => {
  const sheet = await screen.findByRole("dialog")
  await waitFor(() =>
    expect(sheet.getBoundingClientRect().bottom).toBeLessThanOrEqual(
      window.innerHeight,
    ),
  )
}
const line = (name = "Répéter") => screen.findByRole("combobox", { name })
const pick = async (option: RegExp, name?: string) => {
  await sheetIsIn()
  await userEvent.click(await line(name))
  await userEvent.click(await screen.findByRole("option", { name: option }))
}
const press = async (name: string) =>
  userEvent.click(await screen.findByRole("button", { name }))

export const Never: Story = {}

/** Two clicks from the event to one that comes back every week. */
export const EveryWeek: Story = {
  play: async ({ args }) => {
    await pick(/^Toutes les semaines/)
    await waitFor(async () =>
      expect(await line()).toHaveTextContent("Tous les jeudis"),
    )
    await press("Enregistrer")
    await waitFor(() => expect(args.onSubmit).toHaveBeenCalled())
    const [, , repeat] = args.onSubmit.mock.calls[0]!
    await expect(repeat?.created?.repeat).toMatchObject({
      every: 1,
      unit: "week",
      from: "2026-10-15",
    })
  },
}

export const Menu: Story = {
  play: async () => {
    await sheetIsIn()
    await userEvent.click(await line())
    const menu = await screen.findByRole("listbox", { name: "Répéter" })
    await expect(within(menu).getAllByRole("option")).toHaveLength(8)
  },
}

/** Three months later, with the day of the last class on offer. */
export const UntilADate: Story = {
  play: async () => {
    await pick(/^Toutes les semaines/)
    await press("À une date")
    await waitFor(() =>
      expect(screen.getByLabelText("Jusqu’au")).toHaveValue("2027-01-15"),
    )
    await expect(
      screen.getByRole("button", { name: /^Jusqu’au dernier cours/ }),
    ).toBeVisible()
  },
}

export const ANumberOfTimes: Story = {
  play: async () => {
    await pick(/^Toutes les semaines/)
    await press("Nombre de fois")
    await waitFor(() =>
      expect(screen.getByText(/^Dernière date/)).toHaveTextContent(
        "Dernière date : jeu. 17 décembre 2026",
      ),
    )
  },
}

const openCustom = async () => {
  await pick(/^Personnaliser/)
  await press("Lundi")
  await waitFor(() =>
    expect(screen.getByRole("button", { name: "Lundi" })).toHaveAttribute(
      "aria-pressed",
      "true",
    ),
  )
}

export const Custom: Story = { play: openCustom }

export const CustomInDark: Story = {
  globals: { scheme: "dark" },
  play: openCustom,
}

/** The menu is a page of the sheet. */
export const ChoicesOnAPhone: Story = {
  globals: phone,
  play: async () => {
    await sheetIsIn()
    await userEvent.click(await line())
    await waitFor(() =>
      expect(
        screen.getByRole("option", { name: "Jamais", selected: true }),
      ).toHaveFocus(),
    )
  },
}

export const CustomOnASmallPhone: Story = {
  globals: smallPhone,
  play: openCustom,
}

/** With the longest day that a last class can have: its button is still on one line. */
export const UntilADateInDarkOnAPhone: Story = {
  args: { repeating: { ...repeatingWith(), lastClass: "2027-09-30" } },
  globals: { scheme: "dark", ...phone },
  play: async (context) => {
    await UntilADate.play?.(context)
    const button = screen.getByRole("button", {
      name: /^Jusqu’au dernier cours/,
    })
    await expect(button.getBoundingClientRect().height).toBe(32)
  },
}

export const InEnglish: Story = {
  globals: { language: "en" },
  play: async () => {
    await pick(/^Every week/, "Repeat")
    await userEvent.click(
      await screen.findByRole("button", { name: "Number of times" }),
    )
    await waitFor(() => expect(screen.getByText(/^Last date/)).toBeVisible())
  },
}

/** The end is before the start: the form says so, and saves nothing. */
export const EndBeforeTheStart: Story = {
  play: async ({ args }) => {
    await pick(/^Toutes les semaines/)
    await press("À une date")
    const until = await screen.findByLabelText("Jusqu’au")
    await userEvent.clear(until)
    await userEvent.type(until, "2026-10-01")
    await press("Enregistrer")
    await waitFor(() =>
      expect(
        screen.getByText("La fin doit être après le début."),
      ).toBeVisible(),
    )
    await expect(args.onSubmit).not.toHaveBeenCalled()
  },
}

/** "Jamais" on an event that repeats says what it deletes. */
export const Stops: Story = {
  args: { mode: "edit", repeating: repeatingWith(everyThursday) },
  play: async () => {
    await pick(/^Jamais/)
    await waitFor(() =>
      expect(
        screen.getByText("Les dates suivantes seront supprimées."),
      ).toBeVisible(),
    )
  },
}
