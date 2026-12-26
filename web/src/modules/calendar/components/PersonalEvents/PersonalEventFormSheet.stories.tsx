import type { Meta, StoryObj } from "@storybook/react-vite"
import { expect, fn, screen, userEvent, waitFor } from "storybook/test"
import { newEventFormValues } from "@timecalendar/client-core/events"
import { PersonalEventFormSheet } from "./PersonalEventFormSheet"

const existing = {
  title: "Révisions",
  startsAt: new Date(2026, 11, 15, 14, 0),
  endsAt: new Date(2026, 11, 15, 16, 0),
  color: "#4CAF50",
  location: "Bibliothèque",
  description: "Chapitres 1 à 3\nApporter les fiches",
}

const meta = {
  title: "Calendar/PersonalEvents/Form",
  component: PersonalEventFormSheet,
  args: {
    open: true,
    mode: "new",
    initialValues: newEventFormValues(new Date(2026, 11, 15, 9, 0)),
    onSubmit: fn(() => Promise.resolve()),
    onClose: fn(),
  },
  parameters: {
    layout: "fullscreen",
    docs: { story: { inline: false, iframeHeight: 760 } },
  },
} satisfies Meta<typeof PersonalEventFormSheet>

export default meta
type Story = StoryObj<typeof meta>

const phone = { viewport: { value: "phone", isRotated: false } }
const saveButton = (name: string) => screen.findByRole("button", { name })

/** Typed with the keyboard, then saved. */
export const New: Story = {
  play: async ({ args }) => {
    await waitFor(() => expect(screen.getByLabelText("Titre")).toHaveFocus())
    await userEvent.keyboard("Dentiste")
    await userEvent.click(screen.getByRole("radio", { name: "Violet" }))
    await userEvent.click(await saveButton("Enregistrer"))
    await waitFor(() =>
      expect(args.onSubmit).toHaveBeenCalledWith(
        expect.objectContaining({
          title: "Dentiste",
          color: "#9C27B0",
          endsAt: new Date(2026, 11, 15, 10, 0),
        }),
        expect.anything(),
        null,
        args.initialValues,
      ),
    )
  },
}

export const Errors: Story = {
  args: {
    initialValues: { ...existing, title: "", endsAt: existing.startsAt },
  },
  play: async ({ args }) => {
    await userEvent.click(await saveButton("Enregistrer"))
    await waitFor(() =>
      expect(screen.getByText("Un titre est requis.")).toBeVisible(),
    )
    await waitFor(() =>
      expect(
        screen.getByText("La fin doit être après le début."),
      ).toBeVisible(),
    )
    await expect(args.onSubmit).not.toHaveBeenCalled()
  },
}

export const ErrorsInEnglish: Story = {
  args: Errors.args!,
  globals: { language: "en" },
  play: async () => {
    await userEvent.click(await saveButton("Save"))
    await waitFor(() =>
      expect(screen.getByText("A title is required.")).toBeVisible(),
    )
    await waitFor(() =>
      expect(
        screen.getByText("The end must be after the start."),
      ).toBeVisible(),
    )
  },
}

const night = {
  ...existing,
  title: "Garde",
  startsAt: new Date(2026, 11, 15, 20, 0),
  endsAt: new Date(2026, 11, 16, 8, 0),
}

/** Two dates, with their whole names. */
export const EndsAnotherDay: Story = {
  args: { mode: "edit", initialValues: night },
  play: async () => {
    await userEvent.click(
      await screen.findByRole("button", { name: "Finit le même jour" }),
    )
    // The hour stays, and the form says at once what is wrong with it.
    await waitFor(() =>
      expect(
        screen.getByText("La fin doit être après le début."),
      ).toBeVisible(),
    )
    await userEvent.click(
      screen.getByRole("button", { name: "Finit un autre jour" }),
    )
    await waitFor(() =>
      expect(screen.queryByText("La fin doit être après le début.")).toBeNull(),
    )
    await expect(screen.getByLabelText("Date de fin")).toHaveValue("2026-12-16")
  },
}

export const EndsAnotherDayInDarkOnAPhone: Story = {
  args: { mode: "edit", initialValues: night },
  globals: { scheme: "dark", ...phone },
}

/** The end is cut until the student is in the field. */
export const LongTitle: Story = {
  args: {
    mode: "edit",
    initialValues: {
      ...existing,
      title: "Révisions du partiel de probabilités avec toute la promo",
    },
  },
}

/** A colour that is no preset stays on offer. */
export const Edit: Story = {
  args: {
    mode: "edit",
    initialValues: { ...existing, color: "#123ABC" },
  },
  play: async () => {
    await expect(
      screen.getByRole("radio", { name: "Couleur actuelle" }),
    ).toBeChecked()
  },
}

export const EditInDark: Story = {
  args: { mode: "edit", initialValues: existing },
  globals: { scheme: "dark" },
}

export const EditInDarkEnglishOnAPhone: Story = {
  args: EditInDark.args!,
  globals: { scheme: "dark", language: "en", ...phone },
}

/** The eight colors are on one line. */
export const NewOnAPhone: Story = {
  globals: phone,
  play: async () => {
    const sheet = await screen.findByRole("dialog")
    // Once it has slid in.
    await waitFor(() =>
      expect(sheet.getBoundingClientRect().bottom).toBeLessThanOrEqual(
        window.innerHeight,
      ),
    )
    const lines = screen
      .getAllByRole("radio")
      .map((color) => Math.round(color.getBoundingClientRect().top))
    await expect(lines).toHaveLength(8)
    await expect(new Set(lines).size).toBe(1)
  },
}

export const NewOnASmallPhone: Story = {
  globals: { viewport: { value: "smallPhone", isRotated: false } },
}

/** Another tab removed the event while the form was open. */
export const Gone: Story = {
  args: { mode: "edit", initialValues: existing, notice: "gone" },
}

/** Another tab changed the event: what is typed stays, and nothing can be saved. */
export const Changed: Story = {
  args: { mode: "edit", initialValues: existing, notice: "changed" },
  play: async () => {
    await expect(await screen.findByRole("alert")).toHaveTextContent(
      "Cet événement a changé. Rouvrez-le pour continuer.",
    )
  },
}

export const ChangedInDarkEnglishOnAPhone: Story = {
  args: Changed.args!,
  globals: { scheme: "dark", language: "en", ...phone },
}

/** A date of a series that has its own hours keeps them for itself. */
export const OnlyThisDate: Story = {
  args: { mode: "edit", initialValues: existing, isOnlyThisDate: () => true },
}

/** Closing asks first once something is typed. */
export const AsksBeforeDiscarding: Story = {
  play: async ({ args }) => {
    await userEvent.type(screen.getByLabelText("Titre"), "Sport")
    await userEvent.click(screen.getByRole("button", { name: "Annuler" }))
    await waitFor(() =>
      expect(
        screen.getByRole("dialog", {
          name: "Abandonner les modifications ?",
        }),
      ).toBeVisible(),
    )
    await expect(args.onClose).not.toHaveBeenCalled()
  },
}
