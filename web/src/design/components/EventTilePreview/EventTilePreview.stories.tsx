import Box from "@mui/material/Box"
import Stack from "@mui/material/Stack"
import type { Meta, StoryObj } from "@storybook/react-vite"
import { EventTilePreview } from "./EventTilePreview"

const meta = {
  title: "Components/EventTilePreview",
  component: EventTilePreview,
  args: {
    title: "Algorithmique",
    time: "08:30 – 10:00",
    location: "B204",
    color: "#2196F3",
    height: 72,
  },
  render: (args) => (
    <Box sx={{ width: 220 }}>
      <EventTilePreview {...args} />
    </Box>
  ),
} satisfies Meta<typeof EventTilePreview>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {}

export const IncreasedContrast: Story = { args: { increasedContrast: true } }

export const Palette: Story = {
  render: () => (
    <Box
      sx={(theme) => ({
        display: "grid",
        gap: 2,
        gridTemplateColumns: "repeat(3, 180px)",
        p: 4,
        borderRadius: "16px",
        backgroundColor: (theme.vars ?? theme).palette.calendar.canvas,
      })}
    >
      {[
        ["Mathématiques", "#E91E63", "A201"],
        ["Physique", "#4CAF50", "Labo B105"],
        ["TD Chimie", "#FF9800", "C302"],
        ["Anglais", "#FF7043", "A113"],
        ["Design d’interface", "#673AB7", "Studio 3"],
        ["Économie", "#009688", "Amphi 2"],
        ["Histoire", "#795548", "D010"],
        ["Sport", "#FFEB3B", "Gymnase"],
        ["Réunion", "not-a-colour", "En ligne"],
      ].map(([title = "", color = "", location]) => (
        <EventTilePreview
          key={title}
          title={title}
          color={color}
          location={location}
          time="10:15 – 11:45"
          height={72}
        />
      ))}
    </Box>
  ),
}

export const LongContent: Story = {
  args: {
    title: "Travaux dirigés de mécanique des fluides et thermodynamique",
    location: "Bâtiment des sciences, amphithéâtre Marie Curie",
  },
}

export const Stacked: Story = {
  render: (args) => (
    <Stack spacing={1} sx={{ width: 220 }}>
      <EventTilePreview {...args} />
      <EventTilePreview {...args} title="Anglais" color="#FF7043" />
    </Stack>
  ),
}
