import type { Meta, StoryObj } from "@storybook/react-vite"
import { expect, fn, screen, userEvent, waitFor } from "storybook/test"
import { toPersonalWorkspaceEvent } from "../../business/personalEvents"
import { PersonalEventDetailSheetUI } from "./PersonalEventDetailSheetUI"

const eventOf = (title: string, texts: object = {}) =>
  toPersonalWorkspaceEvent(
    {
      id: "event-1",
      title,
      color: "#009688",
      time: {
        start: new Date(2026, 11, 15, 14, 0).toISOString(),
        end: new Date(2026, 11, 15, 16, 0).toISOString(),
      },
      ...texts,
    },
    "Événements personnels",
  )

const meta = {
  title: "Calendar/PersonalEvents/Details",
  component: PersonalEventDetailSheetUI,
  args: {
    event: eventOf("Révisions", {
      location: "Bibliothèque",
      description: "Chapitres 1 à 3\nhttps://example.org/fiches",
    }),
    open: true,
    onClose: fn(),
    onEdit: fn(),
    onRemove: fn(),
  },
  parameters: {
    layout: "fullscreen",
    docs: { story: { inline: false, iframeHeight: 520 } },
  },
} satisfies Meta<typeof PersonalEventDetailSheetUI>

export default meta
type Story = StoryObj<typeof meta>

export const Full: Story = {
  play: async ({ args }) => {
    await userEvent.click(
      await screen.findByRole("button", { name: "Modifier" }),
    )
    await expect(args.onEdit).toHaveBeenCalledOnce()
    await userEvent.click(screen.getByRole("button", { name: "Supprimer" }))
    await expect(args.onRemove).toHaveBeenCalledOnce()
  },
}

/** Only what every event has, in English and in the dark. */
export const TitleOnlyInDarkEnglish: Story = {
  args: { event: eventOf("Sport") },
  globals: { scheme: "dark", language: "en" },
  play: async () => {
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Edit" })).toBeVisible(),
    )
    await waitFor(() => expect(screen.getByText("Personal")).toBeVisible())
  },
}

/** An exam word in the title makes it an exam, like on the phone. */
export const Exam: Story = { args: { event: eventOf("Partiel d’anglais") } }

export const Phone: Story = {
  globals: { viewport: { value: "phone", isRotated: false } },
}
