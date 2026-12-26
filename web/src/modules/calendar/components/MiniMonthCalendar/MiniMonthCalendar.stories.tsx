import Box from "@mui/material/Box"
import type { Meta, StoryObj } from "@storybook/react-vite"
import { startOfMonth } from "date-fns"
import { useState } from "react"
import { fn } from "storybook/test"
import { MiniMonthCalendar } from "./MiniMonthCalendar"
import { showOnce } from "../../testing/weeklySeries"
import { STORY_NOW, weekEvents } from "../storyFixtures"

const meta = {
  title: "Calendar/MiniMonthCalendar",
  component: MiniMonthCalendar,
  args: {
    anchorDate: STORY_NOW,
    now: STORY_NOW,
    events: showOnce(weekEvents),
    onSelectDate: fn(),
  },
  decorators: [
    (Story) => (
      <Box sx={{ width: 260 }}>
        <Story />
      </Box>
    ),
  ],
} satisfies Meta<typeof MiniMonthCalendar>

export default meta
type Story = StoryObj<typeof meta>

/** Pick a day: it becomes the anchor and its week is tinted. Dots mark busy days. */
export const Interactive: Story = {
  render: function Render(args) {
    const [anchor, setAnchor] = useState(args.anchorDate)
    return (
      <MiniMonthCalendar
        {...args}
        // A new month remounts the grid, as in the workspace sidebar.
        key={startOfMonth(anchor).getTime()}
        anchorDate={anchor}
        onSelectDate={(date) => {
          setAnchor(date)
          args.onSelectDate(date)
        }}
      />
    )
  },
}

export const WithoutCourses: Story = { args: { events: showOnce([]) } }
