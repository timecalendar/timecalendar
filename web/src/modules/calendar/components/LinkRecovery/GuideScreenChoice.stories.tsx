import type { Meta, StoryObj } from "@storybook/react-vite"
import { GuideScreenChoice } from "./GuideScreenChoice"

const meta = {
  title: "Calendar/GuideScreenChoice",
  component: GuideScreenChoice,
  args: { onChoose: () => {} },
} satisfies Meta<typeof GuideScreenChoice>

export default meta
type Story = StoryObj<typeof meta>

/** Two screens of ADE: students know theirs by sight. */
export const Ade: Story = { args: { guide: "ade" } }

/** Celcat sends its link by e-mail, or shows it in a list. */
export const Celcat: Story = { args: { guide: "celcat" } }
