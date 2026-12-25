import DeleteOutlineRounded from "@mui/icons-material/DeleteOutlineRounded"
import DownloadRounded from "@mui/icons-material/DownloadRounded"
import Stack from "@mui/material/Stack"
import type { Meta, StoryObj } from "@storybook/react-vite"
import { expect, fn, waitFor } from "storybook/test"
import { AA_TEXT } from "../../color"
import { paintedContrast } from "../../testing"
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

const expectReadable = async (buttons: HTMLElement[]) => {
  for (const button of buttons)
    await waitFor(() =>
      expect(paintedContrast(button)).toBeGreaterThanOrEqual(AA_TEXT),
    )
}

/** Each kind, at rest above and at work under it. */
export const Loading: Story = {
  render: (args) => (
    <Stack spacing={3}>
      {[false, true].map((loading) => (
        <Stack
          key={String(loading)}
          direction="row"
          spacing={3}
          sx={{ alignItems: "center" }}
        >
          <AppButton {...args} loading={loading} />
          <AppButton {...args} loading={loading} variant="outlined" />
          <AppButton {...args} loading={loading} variant="soft" />
          <AppButton {...args} loading={loading} variant="text" />
          <AppButton {...args} loading={loading} size="small" />
          <AppButton {...args} loading={loading} size="large" forward />
          <AppButton
            {...args}
            loading={loading}
            color="error"
            startIcon={<DeleteOutlineRounded />}
          />
        </Stack>
      ))}
    </Stack>
  ),
  play: async ({ canvas }) => {
    const buttons = canvas.getAllByRole("button")
    const atRest = buttons.slice(0, buttons.length / 2)
    const atWork = buttons.slice(buttons.length / 2)
    await expectReadable(atWork)
    for (const [i, button] of atWork.entries()) {
      const label = document.createRange()
      label.selectNodeContents(
        [...button.childNodes].find(({ nodeName }) => nodeName === "#text")!,
      )
      const wheel = button.querySelector("[role=progressbar]")!
      await expect(wheel.getBoundingClientRect().right).toBeLessThan(
        label.getBoundingClientRect().left,
      )
      await expect(button.offsetWidth).toBe(atRest[i]!.offsetWidth)
    }
  },
}

export const LoadingDark: Story = { ...Loading, globals: { scheme: "dark" } }

/** On a raised surface, where its label had the least contrast. */
export const Disabled: Story = {
  args: { startIcon: <DownloadRounded /> },
  render: (args) => (
    <Stack spacing={3} sx={{ p: 4, bgcolor: "bg.raised" }}>
      {[false, true].map((disabled) => (
        <Stack key={String(disabled)} direction="row" spacing={3}>
          <AppButton {...args} disabled={disabled} />
          <AppButton {...args} disabled={disabled} variant="outlined" />
          <AppButton {...args} disabled={disabled} variant="soft" />
          <AppButton {...args} disabled={disabled} variant="text" />
          <AppButton {...args} disabled={disabled} color="secondary" />
          <AppButton {...args} disabled={disabled} color="error" />
          <AppButton
            {...args}
            disabled={disabled}
            color="error"
            variant="outlined"
          />
        </Stack>
      ))}
    </Stack>
  ),
  play: ({ canvas }) => expectReadable(canvas.getAllByRole("button")),
}

export const DisabledDark: Story = { ...Disabled, globals: { scheme: "dark" } }
