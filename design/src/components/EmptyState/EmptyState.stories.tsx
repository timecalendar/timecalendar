import CloudDoneOutlined from "@mui/icons-material/CloudDoneOutlined"
import SchoolRounded from "@mui/icons-material/SchoolRounded"
import SearchOffRounded from "@mui/icons-material/SearchOffRounded"
import Button from "@mui/material/Button"
import type { Meta, StoryObj } from "@storybook/react-vite"
import { fn } from "storybook/test"
import { EmptyState } from "./EmptyState"

const meta = {
  title: "Components/EmptyState",
  component: EmptyState,
  args: {
    icon: <SearchOffRounded />,
    title: "Aucun établissement trouvé",
    description:
      "Essayez de modifier votre recherche ou affichez tous les établissements.",
  },
} satisfies Meta<typeof EmptyState>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {}

export const WithAction: Story = {
  args: {
    action: (
      <Button variant="outlined" onClick={fn()}>
        Voir tous les établissements
      </Button>
    ),
  },
}

export const Compact: Story = {
  args: { size: "compact", icon: <SchoolRounded /> },
}

export const InSheet: Story = {
  args: { size: "sheet", tone: "success", icon: <CloudDoneOutlined /> },
}

export const TitleOnly: Story = {
  args: { icon: undefined, description: undefined },
}
