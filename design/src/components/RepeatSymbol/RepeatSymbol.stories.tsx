import Typography from "@mui/material/Typography"
import type { Meta, StoryObj } from "@storybook/react-vite"
import { RepeatSymbol } from "./RepeatSymbol"

const meta = {
  title: "Components/RepeatSymbol",
  component: RepeatSymbol,
  args: { label: "se répète" },
  render: (args) => (
    <Typography sx={{ display: "flex", alignItems: "center", gap: 2 }}>
      Basket
      <RepeatSymbol {...args} />
    </Typography>
  ),
} satisfies Meta<typeof RepeatSymbol>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {}

export const InDark: Story = { globals: { scheme: "dark" } }
