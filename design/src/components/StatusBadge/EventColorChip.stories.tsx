import Stack from "@mui/material/Stack"
import type { Meta, StoryObj } from "@storybook/react-vite"
import { EventColorChip } from "./EventColorChip"

const meta = {
  title: "Components/EventColorChip",
  component: EventColorChip,
  args: { label: "Physique", color: "#4CAF50" },
} satisfies Meta<typeof EventColorChip>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {}

export const Medium: Story = { args: { size: "medium" } }

export const EventColors: Story = {
  render: () => (
    <Stack direction="row" spacing={2} useFlexGap sx={{ flexWrap: "wrap" }}>
      {[
        ["Algorithmique", "#2196F3"],
        ["Design d’interface", "#673AB7"],
        ["Anglais", "#FF7043"],
        ["Mathématiques", "#E91E63"],
        ["Physique", "#4CAF50"],
        ["Chimie", "#FFEB3B"],
      ].map(([label = "", color = ""]) => (
        <EventColorChip key={label} label={label} color={color} />
      ))}
    </Stack>
  ),
}

export const InvalidColor: Story = { args: { color: "not-a-colour" } }

export const LongContent: Story = {
  render: () => (
    <Stack sx={{ width: 200 }}>
      <EventColorChip
        label="Travaux dirigés de mécanique des fluides"
        color="#009688"
      />
    </Stack>
  ),
}
