import Stack from "@mui/material/Stack"
import Typography from "@mui/material/Typography"
import type { Meta, StoryObj } from "@storybook/react-vite"
import { EventColorBar } from "./EventColorBar"

const meta = {
  title: "Components/EventColorBar",
  component: EventColorBar,
  args: { color: "#009688" },
  render: (args) => (
    <Stack direction="row" spacing={3}>
      <EventColorBar {...args} />
      <Typography variant="h3" sx={{ maxWidth: 200 }}>
        Basket avec l’équipe du lycée
      </Typography>
    </Stack>
  ),
} satisfies Meta<typeof EventColorBar>

export default meta
type Story = StoryObj<typeof meta>

/** As high as the title. */
export const Default: Story = {}

export const InDark: Story = { globals: { scheme: "dark" } }
