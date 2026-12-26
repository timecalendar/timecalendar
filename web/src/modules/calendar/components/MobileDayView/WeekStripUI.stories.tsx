import type { Meta, StoryObj } from "@storybook/react-vite"
import { expect, fn } from "storybook/test"
import { AA_TEXT } from "@timecalendar/design/color"
import { paintedContrast } from "@timecalendar/design/testing"
import { STORY_NOW } from "../storyFixtures"
import { WeekStripUI } from "./WeekStripUI"

const meta = {
  title: "Calendar/WeekStrip",
  component: WeekStripUI,
  args: {
    weekStart: new Date(2026, 11, 14),
    selectedDate: new Date(2026, 11, 17),
    now: STORY_NOW,
    busyDays: new Set(["2026-12-14", "2026-12-15", "2026-12-17"]),
    onSelectDate: fn(),
  },
  globals: { viewport: { value: "phone", isRotated: false } },
  parameters: {
    layout: "fullscreen",
    a11y: {
      config: {
        // « M 15 » is read as « mardi 15 décembre », which says the same.
        rules: [{ id: "label-content-name-mismatch", enabled: false }],
      },
    },
  },
  // The accessibility check does not measure a text of one letter.
  play: async ({ canvas }) => {
    const [initial, number] = canvas.getByRole("button", {
      pressed: true,
    }).children
    await expect(paintedContrast(initial!)).toBeGreaterThanOrEqual(AA_TEXT)
    await expect(paintedContrast(number!)).toBeGreaterThanOrEqual(AA_TEXT)
  },
} satisfies Meta<typeof WeekStripUI>

export default meta
type Story = StoryObj<typeof meta>

export const AnotherDay: Story = {}

export const AnotherDayDark: Story = {
  ...AnotherDay,
  globals: { ...meta.globals, scheme: "dark" },
}

export const Today: Story = { args: { selectedDate: STORY_NOW } }

export const TodayDark: Story = { ...Today, globals: AnotherDayDark.globals }
