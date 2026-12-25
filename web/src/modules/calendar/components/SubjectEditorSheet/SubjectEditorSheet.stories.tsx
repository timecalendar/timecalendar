import type { Meta, StoryObj } from "@storybook/react-vite"
import { expect, fn, screen, userEvent, waitFor } from "storybook/test"
import { withToasts } from "../../testing/storyWorkspace"
import { SubjectEditorSheet } from "./SubjectEditorSheet"

const subject = {
  key: "bases de donnees",
  rawTitle: "Bases de données",
  displayTitle: "Bases de données",
  feedColor: "#10B981",
  effectiveColor: "#10B981",
  occurrences: 12,
  examRule: "auto",
  isCustomized: true,
} as const

const meta = {
  title: "Calendar/SubjectEditor",
  component: SubjectEditorSheet,
  args: { subject, open: true, onClose: fn() },
  decorators: [withToasts],
  parameters: {
    layout: "fullscreen",
    docs: { story: { inline: false, iframeHeight: 720 } },
  },
} satisfies Meta<typeof SubjectEditorSheet>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {}

export const InDark: Story = { globals: { scheme: "dark" } }

const phone = { viewport: { value: "phone", isRotated: false } }

export const Phone: Story = { globals: phone }

export const PhoneInDark: Story = { globals: { ...phone, scheme: "dark" } }

/** The form scrolls, and its answers stay in view. */
export const LargeText: Story = {
  globals: phone,
  beforeEach: () => {
    document.documentElement.style.fontSize = "200%"
    return () => {
      document.documentElement.style.fontSize = ""
    }
  },
  play: async () => {
    const save = await screen.findByRole("button", { name: "Enregistrer" })
    await userEvent.click(await screen.findByRole("radio", { name: "Rouge" }))
    await waitFor(() => expect(save).toBeEnabled())
    for (const name of ["Réinitialiser", "Annuler", "Enregistrer"]) {
      const box = screen.getByRole("button", { name }).getBoundingClientRect()
      await expect(box.bottom).toBeLessThanOrEqual(window.innerHeight)
      await expect(box.right).toBeLessThanOrEqual(window.innerWidth)
    }
  },
}
