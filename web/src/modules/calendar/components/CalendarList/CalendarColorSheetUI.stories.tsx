import type { Meta, StoryObj } from "@storybook/react-vite"
import { useState } from "react"
import { expect, screen } from "storybook/test"
import type { SavedCalendar } from "../../types"
import { CalendarColorSheetUI } from "./CalendarColorSheetUI"

const calendar: SavedCalendar = {
  id: "calendar-1",
  token: "calendar-token-1",
  name: "L2 Informatique",
  color: "#3B82F6",
  visible: true,
}

function ColorSheetDemo({ initial }: { initial: SavedCalendar }) {
  const [color, setColor] = useState(initial.color)
  return (
    <CalendarColorSheetUI
      calendar={{ ...initial, color }}
      onClose={() => undefined}
      onChange={(_, next) => setColor(next)}
    />
  )
}

const meta = {
  component: ColorSheetDemo,
  args: { initial: calendar },
} satisfies Meta<typeof ColorSheetDemo>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {
  play: async ({ userEvent }) => {
    const [first, second] = await screen.findAllByRole("radio")
    await expect(second).toBeChecked()
    await userEvent.click(first!)
    await expect(first).toBeChecked()
  },
}

/** The school's own colour is not one of the palette. */
export const ColorOutsideThePalette: Story = {
  args: { initial: { ...calendar, color: "#123456" } },
  play: async ({ userEvent }) => {
    const [own, first] = await screen.findAllByRole("radio")
    await expect(own).toHaveAccessibleName("Couleur actuelle")
    await expect(own).toBeChecked()
    await userEvent.click(own!)
    await userEvent.keyboard("{ArrowRight}")
    await expect(first).toBeChecked()
    await userEvent.keyboard("{ArrowLeft}")
    await expect(own).toBeChecked()
  },
}
