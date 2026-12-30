import Box from "@mui/material/Box"
import Stack from "@mui/material/Stack"
import Typography from "@mui/material/Typography"
import type { Meta, StoryObj } from "@storybook/react-vite"
import { CalendarEventTileUI } from "./CalendarEventTileUI"
import { eventTileHostSx } from "./eventTileSx"
import { storyEvent, storyRepeat } from "./storyFixtures"

const meta = {
  title: "Calendar/CalendarEventTile",
  component: CalendarEventTileUI,
  args: {
    event: storyEvent(),
    timeText: "08:30 – 10:00",
  },
  decorators: [
    (Story, { parameters }) => (
      <Box
        sx={(theme) => ({
          ...eventTileHostSx(theme),
          width: (parameters.tileWidth as number | undefined) ?? 200,
          height: (parameters.tileHeight as number | undefined) ?? 84,
        })}
      >
        <Story />
      </Box>
    ),
  ],
} satisfies Meta<typeof CalendarEventTileUI>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {}

/** A 45-minute slot in a narrow week column: title and time on one line. */
export const DenseNarrowColumn: Story = {
  args: {
    compact: true,
    timeText: "10:15 – 11:00",
    event: storyEvent({
      title: "Anglais scientifique",
      location: "Salle L010",
    }),
  },
  parameters: { tileWidth: 96, tileHeight: 26 },
}

export const AllDay: Story = {
  args: {
    allDay: true,
    timeText: undefined,
    event: storyEvent({
      title: "Journée pédagogique",
      allDay: true,
      color: "#E91E63",
      location: "Campus",
    }),
  },
  parameters: { tileWidth: 260, tileHeight: 24 },
}

export const Canceled: Story = {
  args: {
    event: storyEvent({ canceled: true, title: "Développement web" }),
  },
}

export const Exam: Story = {
  args: {
    event: storyEvent({
      type: "exam",
      title: "Examen de mathématiques",
      color: "#8B5CF6",
      location: "Gymnase",
    }),
  },
}

/** Two of its five tasks are done. */
export const WithTasks: Story = {
  args: { event: storyEvent({ taskCount: { done: 2, total: 5 } }) },
}

export const WithTasksEnglishDark: Story = {
  ...WithTasks,
  globals: { scheme: "dark", language: "en" },
}

export const AllDayWithTasks: Story = {
  args: {
    ...AllDay.args,
    event: storyEvent({
      title: "Journée portes ouvertes",
      allDay: true,
      location: "Campus de la Doua",
      taskCount: { done: 10, total: 12 },
    }),
  },
}

const TRAINING = {
  title: "Entraînement de basket",
  type: "personal",
  color: "#E91E63",
  location: "Gymnase",
  repeat: storyRepeat,
} as const

/** The room of the symbol stays free, whatever the length of the title. */
export const Repeats: Story = { args: { event: storyEvent(TRAINING) } }

export const RepeatsEnglishDark: Story = {
  ...Repeats,
  globals: { scheme: "dark", language: "en" },
}

export const RepeatsInOneLine: Story = {
  ...DenseNarrowColumn,
  args: { ...DenseNarrowColumn.args, event: storyEvent(TRAINING) },
}

/** The title keeps the room of the symbol. A screen reader still says that it repeats. */
export const RepeatsWithoutRoom: Story = {
  args: Repeats.args,
  parameters: { tileWidth: 64, tileHeight: 84 },
}

export const Past: Story = { args: { isPast: true } }

const PALETTE = [
  { label: "Rose vif", color: "#E91E63" },
  { label: "Bleu vif", color: "#3B82F6" },
  { label: "Vert vif", color: "#10B981" },
  { label: "Jaune vif", color: "#FACC15" },
  { label: "Ardoise terne", color: "#64748B" },
  { label: "Sable terne", color: "#C2B280" },
  { label: "Olive terne", color: "#6B7A3A" },
  { label: "Très sombre", color: "#1F2937" },
]

/** The OKLCH appearance keeps every source colour readable, in both schemes. */
export const VividAndMutedColors: Story = {
  parameters: { tileWidth: 640, tileHeight: "auto" },
  render: (args) => (
    <Box
      sx={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 2 }}
    >
      {PALETTE.map(({ label, color }) => (
        <Stack key={color} spacing={1}>
          <Typography variant="caption" sx={{ color: "text.secondary" }}>
            {label}
          </Typography>
          <Box sx={{ height: 72 }}>
            <CalendarEventTileUI
              {...args}
              event={storyEvent({ uid: color, color, title: "Réseaux" })}
            />
          </Box>
        </Stack>
      ))}
    </Box>
  ),
}
