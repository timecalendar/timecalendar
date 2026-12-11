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
  args: { disabled: true },
  // WCAG 1.4.3 exempts inactive controls.
  parameters: {
    a11y: { config: { rules: [{ id: "color-contrast", enabled: false }] } },
  },
}
