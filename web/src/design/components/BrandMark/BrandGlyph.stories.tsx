import Stack from "@mui/material/Stack"
import type { Meta, StoryObj } from "@storybook/react-vite"
import { BrandGlyph } from "./BrandGlyph"

const meta = {
  title: "Components/BrandGlyph",
  component: BrandGlyph,
  args: { size: 32 },
} satisfies Meta<typeof BrandGlyph>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {}

export const Sizes: Story = {
  render: () => (
    <Stack direction="row" spacing={6} sx={{ alignItems: "center" }}>
      <BrandGlyph size={24} />
      <BrandGlyph size={32} />
      <BrandGlyph size={48} />
      <BrandGlyph size={96} />
    </Stack>
  ),
}
