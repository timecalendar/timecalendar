import type { Meta, StoryObj } from "@storybook/react-vite"
import { expect, fn, screen } from "storybook/test"
import { CalendarIdSheet } from "./CalendarIdSheet"

const serverId = "3b0c6f52-8a1d-4e97-b2c4-5d7e9f016a38"

const meta = {
  title: "Calendar/CalendarIdSheet",
  component: CalendarIdSheet,
  args: { calendar: { name: "L3 Informatique", serverId }, onClose: fn() },
  parameters: { layout: "fullscreen" },
  globals: { viewport: { value: "phone", isRotated: false } },
  play: async () => {
    const id = await screen.findByText(serverId)
    await expect(id.scrollWidth).toBeLessThanOrEqual(id.clientWidth)
  },
} satisfies Meta<typeof CalendarIdSheet>

export default meta
type Story = StoryObj<typeof meta>

export const French: Story = {}

export const English: Story = {
  globals: {
    language: "en",
    viewport: { value: "phone", isRotated: false },
  },
}
