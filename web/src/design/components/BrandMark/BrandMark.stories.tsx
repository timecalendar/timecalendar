import Box from "@mui/material/Box"
import Stack from "@mui/material/Stack"
import type { Meta, StoryObj } from "@storybook/react-vite"
import { BrandMark } from "./BrandMark"

const meta = {
  title: "Components/BrandMark",
  component: BrandMark,
  args: { size: "md" },
} satisfies Meta<typeof BrandMark>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {}

export const Sizes: Story = {
  render: () => (
    <Stack spacing={6}>
      <BrandMark size="sm" />
      <BrandMark size="md" />
      <BrandMark size="lg" />
    </Stack>
  ),
}

export const GlyphOnly: Story = { args: { glyphOnly: true, size: "lg" } }

export const OnBrand: Story = {
  args: { inverse: true, size: "lg" },
  render: (args) => (
    <Box sx={{ p: 6, borderRadius: "16px", backgroundColor: "accent.active" }}>
      <BrandMark {...args} />
    </Box>
  ),
}
