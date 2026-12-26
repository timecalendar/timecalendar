import type { Meta, StoryObj } from "@storybook/react-vite"
import { expect, fn, screen, waitFor } from "storybook/test"
import { AA_TEXT } from "@timecalendar/design/color"
import { paintedContrast } from "@timecalendar/design/testing"
import { ToolbarMoreMenu } from "./ToolbarMoreMenu"

const meta = {
  title: "Calendar/ToolbarMoreMenu",
  component: ToolbarMoreMenu,
  args: {
    hasTimetable: true,
    mobile: true,
    sync: {
      visible: true,
      fetching: false,
      error: false,
      lastSyncedAt: null,
      onRefresh: fn(),
    },
    onPrint: fn(),
    onShowShortcuts: fn(),
  },
  globals: { viewport: { value: "phone", isRotated: false } },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button"))
    const row = await screen.findByRole("menuitem", { name: /Actualiser/ })
    // The menu fades in.
    await waitFor(() => expect(row).toBeVisible())
  },
} satisfies Meta<typeof ToolbarMoreMenu>

export default meta
type Story = StoryObj<typeof meta>

export const Phone: Story = {}

/** The row is disabled then, which the accessibility check does not look at. */
export const Refreshing: Story = {
  args: { sync: { ...meta.args.sync, fetching: true } },
  play: async (context) => {
    await meta.play(context)
    for (const text of ["Actualiser", "Actualisation…"])
      await waitFor(() =>
        expect(paintedContrast(screen.getByText(text))).toBeGreaterThanOrEqual(
          AA_TEXT,
        ),
      )
  },
}

export const RefreshingDark: Story = {
  ...Refreshing,
  globals: { ...meta.globals, scheme: "dark" },
}
