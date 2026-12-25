import DeleteOutlineRounded from "@mui/icons-material/DeleteOutlineRounded"
import DownloadRounded from "@mui/icons-material/DownloadRounded"
import Stack from "@mui/material/Stack"
import type { Meta, StoryObj } from "@storybook/react-vite"
import { fn } from "storybook/test"
import { AppButton } from "./AppButton"

const meta = {
  title: "Components/AppButton",
  component: AppButton,
  args: { children: "Démarrer", onClick: fn() },
} satisfies Meta<typeof AppButton>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {}

export const Forward: Story = { args: { forward: true, size: "large" } }

export const Variants: Story = {
  render: (args) => (
    <Stack direction="row" spacing={3} useFlexGap sx={{ flexWrap: "wrap" }}>
      <AppButton {...args}>Contained</AppButton>
      <AppButton {...args} variant="outlined">
        Outlined
      </AppButton>
      <AppButton {...args} variant="soft">
        Soft
      </AppButton>
      <AppButton {...args} variant="text">
        Text
      </AppButton>
      <AppButton {...args} color="secondary">
        Secondary
      </AppButton>
    </Stack>
  ),
}

export const VariantsDark: Story = {
  ...Variants,
  globals: { scheme: "dark" },
}

/** What deletes: filled for the answer, outlined next to a safer one, text to start. */
export const Danger: Story = {
  args: {
    color: "error",
    startIcon: <DeleteOutlineRounded />,
    children: "Supprimer",
  },
  render: (args) => (
    <Stack direction="row" spacing={3} useFlexGap sx={{ flexWrap: "wrap" }}>
      <AppButton {...args} />
      <AppButton {...args} variant="outlined" />
      <AppButton {...args} variant="text" />
    </Stack>
  ),
}

export const DangerDark: Story = { ...Danger, globals: { scheme: "dark" } }

/** One height for one line, and 4 px above and under two. */
export const LongLabel: Story = {
  args: { children: "Se déconnecter de tous les autres appareils" },
  render: (args) => (
    <Stack spacing={3} sx={{ width: 220 }}>
      <AppButton {...args} />
      <AppButton {...args} variant="outlined" size="small" />
      <AppButton {...args} variant="text" />
    </Stack>
  ),
}

export const Sizes: Story = {
  render: (args) => (
    <Stack direction="row" spacing={3} sx={{ alignItems: "center" }}>
      <AppButton {...args} size="small">
        Small
      </AppButton>
      <AppButton {...args}>Medium</AppButton>
      <AppButton {...args} size="large">
        Large
      </AppButton>
    </Stack>
  ),
}

export const WithIcon: Story = {
  args: { startIcon: <DownloadRounded />, children: "Télécharger" },
}

export const Loading: Story = { args: { loading: true } }

export const Disabled: Story = {
  args: { disabled: true, startIcon: <DownloadRounded /> },
  render: (args) => (
    <Stack direction="row" spacing={3} useFlexGap sx={{ flexWrap: "wrap" }}>
      <AppButton {...args} />
      <AppButton {...args} variant="outlined" />
      <AppButton {...args} variant="soft" />
      <AppButton {...args} variant="text" />
      <AppButton {...args} color="secondary" />
      <AppButton {...args} color="error" />
      <AppButton {...args} color="error" variant="outlined" />
    </Stack>
  ),
  // WCAG 1.4.3 exempts inactive controls.
  parameters: {
    a11y: { config: { rules: [{ id: "color-contrast", enabled: false }] } },
  },
}

export const DisabledDark: Story = { ...Disabled, globals: { scheme: "dark" } }
