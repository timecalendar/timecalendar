import CheckCircleRounded from "@mui/icons-material/CheckCircleRounded"
import Stack from "@mui/material/Stack"
import type { Meta, StoryObj } from "@storybook/react-vite"
import { EventColorChip, StatusBadge } from "./StatusBadge"

const meta = {
  title: "Components/StatusBadge",
  component: StatusBadge,
  args: { label: "Synchronisé", tone: "success" },
} satisfies Meta<typeof StatusBadge>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {}

export const Tones: Story = {
  render: (args) => (
    <Stack direction="row" spacing={2} useFlexGap sx={{ flexWrap: "wrap" }}>
      <StatusBadge {...args} tone="neutral" label="Brouillon" />
      <StatusBadge {...args} tone="accent" label="Nouveau" />
      <StatusBadge {...args} tone="success" label="Synchronisé" />
      <StatusBadge {...args} tone="warning" label="Modifié" />
      <StatusBadge {...args} tone="danger" label="Annulé" />
      <StatusBadge {...args} tone="info" label="Information" />
    </Stack>
  ),
}

export const WithIcon: Story = {
  args: { icon: <CheckCircleRounded />, size: "medium" },
}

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

export const LongContent: Story = {
  render: () => (
    <Stack sx={{ width: 200 }} spacing={2}>
      <StatusBadge label="Mise à jour de l’emploi du temps en cours" />
      <EventColorChip
        label="Travaux dirigés de mécanique des fluides"
        color="#009688"
      />
    </Stack>
  ),
}
