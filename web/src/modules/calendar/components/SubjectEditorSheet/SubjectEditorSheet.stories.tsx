import type { Meta, StoryObj } from "@storybook/react-vite"
import { normalizeSubjectKey } from "@timecalendar/client-core/subjects"
import { expect, fn, screen, userEvent, waitFor } from "storybook/test"
import { openPhoneKeyboard, withLargeText } from "@timecalendar/design/testing"
import { withToasts } from "../../testing/storyWorkspace"
import { SubjectEditorSheet } from "./SubjectEditorSheet"

const TITLE = "Bases de données"
const subject = {
  key: normalizeSubjectKey(TITLE),
  rawTitle: TITLE,
  displayTitle: TITLE,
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
  beforeEach: withLargeText,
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

/** The last field is typed in, and the three answers are one scroll away. */
export const LargeTextWithKeyboard: Story = {
  globals: { viewport: { value: "smallPhone", isRotated: false } },
  beforeEach: withLargeText,
  play: async () => {
    const note = await screen.findByLabelText(/^Note de la/)
    await userEvent.click(note)
    openPhoneKeyboard(260)
    const limit = window.innerHeight - 260
    const sheet = screen.getByRole("dialog")
    await waitFor(async () => {
      const box = note.getBoundingClientRect()
      await expect(box.bottom).toBeLessThanOrEqual(limit)
      await expect(box.top).toBeGreaterThanOrEqual(
        sheet.getBoundingClientRect().top,
      )
    })
    sheet.scrollTop = sheet.scrollHeight
    for (const name of ["Réinitialiser", "Annuler", "Enregistrer"]) {
      const box = screen.getByRole("button", { name }).getBoundingClientRect()
      await expect(box.bottom).toBeLessThanOrEqual(limit)
    }
  },
}

/** A saved colour that is not one of the palette. */
export const ColorOutsideThePalette: Story = {
  args: { subject: { ...subject, effectiveColor: "#123456" } },
  play: async () => {
    const own = await screen.findByRole("radio", { name: "Couleur actuelle" })
    await expect(own).toBeChecked()
    await userEvent.click(screen.getByRole("radio", { name: "Rouge" }))
    await userEvent.click(own)
    await expect(own).toBeChecked()
  },
}
