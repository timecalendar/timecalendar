import type { Meta, StoryObj } from "@storybook/react-vite"
import { expect, fn, screen, userEvent, within } from "storybook/test"
import { inEnglish } from "../../testing/storyWorkspace"
import { STORY_NOW, storyEvent, weekEvents } from "../storyFixtures"
import { CourseSearchDialog } from "./CourseSearchDialog"

/** One session a day, more than the list shows at first. */
const sessions = Array.from({ length: 50 }, (_, index) =>
  storyEvent({
    uid: `maths-${index}`,
    title: "Mathématiques",
    start: new Date(2026, 11, 16 + index, 8, 30).toISOString(),
    end: new Date(2026, 11, 16 + index, 10, 0).toISOString(),
    location: `Salle ${index + 1}`,
  }),
)

const meta = {
  title: "Calendar/CourseSearch",
  component: CourseSearchDialog,
  args: {
    open: true,
    onClose: fn(),
    onPick: fn(),
    events: sessions,
    now: STORY_NOW,
  },
  parameters: {
    layout: "fullscreen",
    docs: { story: { inline: false, iframeHeight: 700 } },
  },
} satisfies Meta<typeof CourseSearchDialog>

export default meta
type Story = StoryObj<typeof meta>

const options = () => within(screen.getByRole("listbox")).getAllByRole("option")

/** The end of the list, with its button. */
export const Long: Story = {
  play: async () => {
    const more = await screen.findByRole("button", { name: "Afficher plus" })
    await expect(options()).toHaveLength(40)
    more.scrollIntoView()
  },
}

export const LongDark: Story = { ...Long, globals: { scheme: "dark" } }

export const LongPhone: Story = {
  ...Long,
  globals: { viewport: { value: "phone", isRotated: false } },
}

export const LongEnglish: Story = {
  decorators: [inEnglish],
  play: async () => {
    const more = await screen.findByRole("button", { name: "Show more" })
    more.scrollIntoView()
  },
}

/** The arrow at the end of the list goes on with the next sessions. */
export const AllShown: Story = {
  play: async ({ args }) => {
    await screen.findByRole("combobox")
    await userEvent.keyboard("{Control>}{End}{/Control}{ArrowDown}")
    await expect(options()).toHaveLength(50)
    await expect(
      screen.queryByRole("button", { name: "Afficher plus" }),
    ).toBeNull()
    await userEvent.keyboard("{Enter}")
    await expect(args.onPick).toHaveBeenCalledWith(sessions[40])
  },
}

export const Short: Story = { args: { events: weekEvents } }

export const ShortDark: Story = { ...Short, globals: { scheme: "dark" } }

/** Under the field, the same line as between two lists, focused or not. */
export const ShortPhone: Story = {
  ...Short,
  globals: { viewport: { value: "phone", isRotated: false } },
}

export const ShortPhoneDark: Story = {
  ...Short,
  globals: {
    scheme: "dark",
    viewport: { value: "phone", isRotated: false },
  },
}

export const NoResult: Story = {
  play: async () => {
    await userEvent.type(await screen.findByRole("combobox"), "zzqxw")
    await screen.findByText(/Essayez un autre mot/)
  },
}
