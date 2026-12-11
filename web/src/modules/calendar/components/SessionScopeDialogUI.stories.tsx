import type { Meta, StoryObj } from "@storybook/react-vite"
import { fn } from "storybook/test"
import { SessionScopeDialogUI } from "./SessionScopeDialogUI"

const meta = {
  title: "Calendar/SessionScopeDialog",
  component: SessionScopeDialogUI,
  args: {
    open: true,
    title: "Marquer comme examen",
    onCancel: fn(),
    onConfirm: fn(),
  },
  parameters: {
    layout: "fullscreen",
    docs: { story: { inline: false, iframeHeight: 360 } },
  },
} satisfies Meta<typeof SessionScopeDialogUI>

export default meta
type Story = StoryObj<typeof meta>

export const MarkAsExam: Story = {}

export const NotAnExam: Story = { args: { title: "Pas un examen" } }
