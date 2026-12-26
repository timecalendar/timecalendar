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

export const NewOnAPhone: Story = { globals: phone }

/** Another tab removed the event while the form was open. */
export const Gone: Story = {
  args: { mode: "edit", initialValues: existing, gone: true },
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
