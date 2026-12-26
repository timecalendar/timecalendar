import Box from "@mui/material/Box"
import type { Meta, StoryObj } from "@storybook/react-vite"
import { fn } from "storybook/test"
import { AgendaEventCardUI } from "./AgendaEventCardUI"
import { storyEvent, storyRepeat } from "./storyFixtures"

const event = storyEvent()

const meta = {
  title: "Calendar/AgendaEventCard",
  component: AgendaEventCardUI,
  args: {
    event,
    start: new Date(event.start),
    end: new Date(event.end),
    onSelect: fn(),
  },
  decorators: [
    (Story) => (
      <Box sx={{ width: 420 }}>
        <Story />
      </Box>
    ),
  ],
} satisfies Meta<typeof AgendaEventCardUI>

export default meta
type Story = StoryObj<typeof meta>

export const Standard: Story = {}

export const Ongoing: Story = { args: { ongoing: true } }

export const Canceled: Story = {
  args: { event: storyEvent({ canceled: true, title: "Développement web" }) },
}

/** Several calendars are visible: each card names its own. */
export const WithCalendarBadge: Story = {
  args: { showCalendar: true },
}

/** Two of its five tasks are done. */
export const WithTasks: Story = {
  args: { event: storyEvent({ taskCount: { done: 2, total: 5 } }) },
}

export const WithTasksEnglishDark: Story = {
  ...WithTasks,
  globals: { scheme: "dark", language: "en" },
}

export const Repeats: Story = {
  args: {
    event: storyEvent({
      title: "Entraînement de basket",
      type: "personal",
      color: "#E91E63",
      location: "Gymnase",
      teachers: [],
      repeat: storyRepeat,
    }),
  },
}

export const RepeatsEnglishDark: Story = {
  ...Repeats,
  globals: { scheme: "dark", language: "en" },
}

export const AllDay: Story = {
  args: {
    event: storyEvent({
      title: "Journée portes ouvertes",
      allDay: true,
      type: "class",
      color: "#E91E63",
      location: "Campus",
      teachers: [],
    }),
  },
}

export const LongTitleAndLocation: Story = {
  args: {
    showCalendar: true,
    event: storyEvent({
      title:
        "Introduction à l’apprentissage automatique et aux réseaux de neurones profonds — séance de rattrapage",
      location: "Bâtiment Ada Lovelace, amphithéâtre 3 (rez-de-chaussée)",
      teachers: ["Mme Dupont-Leclerc", "M. Benali", "Mme Nguyen"],
      calendarName: "Master 1 Intelligence artificielle — parcours recherche",
    }),
  },
}
