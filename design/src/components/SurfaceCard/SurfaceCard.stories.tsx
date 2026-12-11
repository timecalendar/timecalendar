import Stack from "@mui/material/Stack"
import Typography from "@mui/material/Typography"
import type { Meta, StoryObj } from "@storybook/react-vite"
import { SurfaceCard } from "./SurfaceCard"

const content = (
  <Stack spacing={2}>
    <Typography variant="title" component="h3">
      Synchronisation permanente
    </Typography>
    <Typography sx={{ color: "text.secondary" }}>
      Nous récupérons en temps réel les dernières modifications de votre emploi
      du temps.
    </Typography>
  </Stack>
)

const meta = {
  title: "Components/SurfaceCard",
  component: SurfaceCard,
  args: { children: content },
  render: (args) => (
    <Stack sx={{ width: 360 }}>
      <SurfaceCard {...args} />
    </Stack>
  ),
} satisfies Meta<typeof SurfaceCard>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {}

export const Sunken: Story = { args: { tone: "sunken" } }

export const Accent: Story = { args: { tone: "accent" } }

export const Interactive: Story = { args: { interactive: true } }

export const Spacious: Story = { args: { padding: "lg" } }
