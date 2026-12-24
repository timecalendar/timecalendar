import type { Meta, StoryObj } from "@storybook/react-vite"
import { expect, fn, userEvent, within } from "storybook/test"
import { WelcomeEmptyStateUI } from "./WelcomeEmptyStateUI"

const meta = {
  title: "Calendar/WelcomeEmptyState",
  component: WelcomeEmptyStateUI,
  args: {
    onAdd: fn(),
    onNewEvent: fn(),
    storageStatus: "Enregistré uniquement dans ce navigateur.",
  },
  parameters: { layout: "fullscreen" },
} satisfies Meta<typeof WelcomeEmptyStateUI>

export default meta
type Story = StoryObj<typeof meta>

/** A timetable can start with a school, a link, or an event of one's own. */
export const Default: Story = {
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement)
    await userEvent.click(
      canvas.getByRole("button", { name: /Créer un événement/ }),
    )
    await expect(args.onNewEvent).toHaveBeenCalledOnce()
    await userEvent.click(
      canvas.getByRole("button", { name: /Choisir mon établissement/ }),
    )
    await expect(args.onAdd).toHaveBeenCalledWith("school")
  },
}

export const Dark: Story = { globals: { scheme: "dark" } }

export const DarkEnglishOnAPhone: Story = {
  globals: {
    scheme: "dark",
    language: "en",
    viewport: { value: "phone", isRotated: false },
  },
}
