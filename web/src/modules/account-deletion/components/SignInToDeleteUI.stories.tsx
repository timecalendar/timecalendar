import type { Meta, StoryObj } from "@storybook/react-vite"
import { SignInToDeleteUI } from "./SignInToDeleteUI"

const meta = {
  title: "Account deletion/SignInToDelete",
  component: SignInToDeleteUI,
  args: { lang: "fr" },
} satisfies Meta<typeof SignInToDeleteUI>

export default meta
type Story = StoryObj<typeof meta>

export const French: Story = {}
export const English: Story = { args: { lang: "en" } }
