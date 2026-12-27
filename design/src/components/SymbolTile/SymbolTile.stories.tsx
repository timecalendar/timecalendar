import CloudDoneOutlined from "@mui/icons-material/CloudDoneOutlined"
import CloudOffOutlined from "@mui/icons-material/CloudOffOutlined"
import DeleteOutlineRounded from "@mui/icons-material/DeleteOutlineRounded"
import DevicesRounded from "@mui/icons-material/DevicesRounded"
import Stack from "@mui/material/Stack"
import type { Meta, StoryObj } from "@storybook/react-vite"
import { SymbolTile } from "./SymbolTile"

const meta = {
  title: "Components/SymbolTile",
  component: SymbolTile,
  args: { icon: <DevicesRounded /> },
} satisfies Meta<typeof SymbolTile>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {}

export const Tones: Story = {
  render: () => (
    <Stack direction="row" spacing={4}>
      <SymbolTile icon={<DevicesRounded />} />
      <SymbolTile icon={<DevicesRounded />} tone="neutral" />
      <SymbolTile icon={<CloudDoneOutlined />} tone="success" />
      <SymbolTile icon={<CloudOffOutlined />} tone="warning" />
      <SymbolTile icon={<DeleteOutlineRounded />} tone="danger" />
    </Stack>
  ),
}

export const Compact: Story = { args: { size: "compact" } }
