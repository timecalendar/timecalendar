import type { Meta, StoryObj } from "@storybook/react-vite"
import { expect, fn, userEvent, within } from "storybook/test"
import { NoCalendarNoticeUI } from "./NoCalendarNoticeUI"

const meta = {
  title: "Calendar/PersonalEvents/NoCalendarNotice",
  component: NoCalendarNoticeUI,
  args: { onAddCalendar: fn() },
  parameters: { layout: "fullscreen" },
} satisfies Meta<typeof NoCalendarNoticeUI>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {
  play: async ({ args, canvasElement }) => {
    await userEvent.click(
      within(canvasElement).getByRole("button", {
        name: "Ajouter un calendrier",
      }),
    )
    await expect(args.onAddCalendar).toHaveBeenCalledOnce()
  },
}

export const DarkEnglishOnAPhone: Story = {
  globals: {
    scheme: "dark",
    language: "en",
    viewport: { value: "phone", isRotated: false },
  },
}
