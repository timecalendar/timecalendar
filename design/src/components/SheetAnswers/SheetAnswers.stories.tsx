import Box from "@mui/material/Box"
import type { Meta, StoryObj } from "@storybook/react-vite"
import { expect } from "storybook/test"
import { AppButton } from "../AppButton/AppButton"
import { SheetAnswers } from "./SheetAnswers"

const cancel = <AppButton variant="text">Annuler</AppButton>

const meta = {
  title: "Components/SheetAnswers",
  component: SheetAnswers,
  args: { cancel, children: <AppButton color="error">Supprimer</AppButton> },
  decorators: [
    (Story) => (
      <Box sx={{ width: 320 }}>
        <Story />
      </Box>
    ),
  ],
} satisfies Meta<typeof SheetAnswers>
export default meta
type Story = StoryObj<typeof meta>

/** Both labels fit: one row. */
export const OneAction: Story = {
  play: async ({ canvas }) => {
    const [first, second] = canvas.getAllByRole("button")
    await expect(first).toHaveTextContent("Annuler")
    await expect(first!.getBoundingClientRect().top).toBe(
      second!.getBoundingClientRect().top,
    )
  },
}

/** They do not fit: the action over cancel. */
export const LongLabel: Story = {
  args: { children: <AppButton>Déconnecter mes autres appareils</AppButton> },
  play: async ({ canvas }) => {
    const [first, second] = canvas.getAllByRole("button")
    await expect(first!.getBoundingClientRect().top).toBeGreaterThan(
      second!.getBoundingClientRect().top,
    )
  },
}

/** Several actions: a column, cancel last. */
export const SeveralActions: Story = {
  args: {
    children: [
      <AppButton key="hide">Masquer plutôt</AppButton>,
      <AppButton key="remove" color="error" variant="outlined">
        Supprimer
      </AppButton>,
    ],
  },
}

export const SeveralActionsInDark: Story = {
  ...SeveralActions,
  globals: { scheme: "dark" },
}

export const OneActionInDark: Story = {
  ...OneAction,
  globals: { scheme: "dark" },
}
