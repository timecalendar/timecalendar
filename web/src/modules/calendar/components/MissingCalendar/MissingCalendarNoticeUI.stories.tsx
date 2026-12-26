import type { Meta, StoryObj } from "@storybook/react-vite"
import { expect, fn } from "storybook/test"
import { designTokens } from "@timecalendar/design/tokens"
import type { SavedCalendar } from "../../types"
import { CalendarListItemUI } from "../CalendarList/CalendarListItemUI"
import { MissingCalendarNoticeUI } from "./MissingCalendarNoticeUI"

const calendar: SavedCalendar = {
  id: "calendar-1",
  token: "calendar-token-1",
  name: "L2 Informatique",
  schoolName: "Université Gustave Eiffel",
  color: "#3B82F6",
  visible: true,
  missingAt: "2026-12-14T08:00:00.000Z",
}

type ListProps = {
  name: string
  onAddAgain: () => void
  onRemove: () => void
}

/** The notice where a student reads it: in the panel, under its calendar. */
function MissingInList({ name, onAddAgain, onRemove }: ListProps) {
  const row = { menuOpen: false, onToggle: fn(), onOpenMenu: fn() }
  return (
    <ul style={{ width: 288, margin: 0, padding: 0, listStyle: "none" }}>
      <CalendarListItemUI
        {...row}
        calendar={{ ...calendar, name }}
        notice={
          <MissingCalendarNoticeUI
            name={name}
            onAddAgain={onAddAgain}
            onRemove={onRemove}
          />
        }
      />
      <CalendarListItemUI
        {...row}
        calendar={{ ...calendar, name: "Anglais B2", color: "#10B981" }}
      />
    </ul>
  )
}

const meta = {
  component: MissingInList,
  args: { name: calendar.name, onAddAgain: fn(), onRemove: fn() },
} satisfies Meta<typeof MissingInList>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {
  play: async ({ args, canvas, globals, userEvent }) => {
    await expect(canvas.getByRole("status")).toBeVisible()
    const [addAgain, remove] = canvas
      .getAllByRole("button")
      .filter((button) => button.hasAttribute("aria-describedby"))
    await expect(addAgain).toHaveAccessibleName(/L2 Informatique/)
    await expect(addAgain).toHaveAccessibleDescription()
    addAgain!.focus()
    await userEvent.keyboard("{Enter}")
    await expect(args.onAddAgain).toHaveBeenCalledOnce()
    await userEvent.tab()
    await expect(remove).toHaveFocus()
    await expect(remove).toHaveAccessibleName("Supprimer L2 Informatique")
    await expect(remove!.querySelector("svg")).toBeVisible()
    const scheme = globals.scheme === "dark" ? "dark" : "light"
    await expect(remove).toHaveStyle({
      color: designTokens.color[scheme].feedback.danger.fg,
    })
    await userEvent.keyboard("{Enter}")
    await expect(args.onRemove).toHaveBeenCalledOnce()
  },
}

export const LongName: Story = {
  args: {
    name: "Licence 3 Informatique, parcours réseaux et systèmes, groupe TD 4",
  },
}

export const Dark: Story = { globals: { scheme: "dark" } }
