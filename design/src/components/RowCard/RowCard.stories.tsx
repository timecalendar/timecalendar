import CloudOutlined from "@mui/icons-material/CloudOutlined"
import DevicesRounded from "@mui/icons-material/DevicesRounded"
import LaptopRounded from "@mui/icons-material/LaptopRounded"
import LogoutRounded from "@mui/icons-material/LogoutRounded"
import type { Meta, StoryObj } from "@storybook/react-vite"
import { fn } from "storybook/test"
import { RowCard } from "./RowCard"
import { RowItem } from "./RowItem"

const meta = {
  title: "Components/RowCard",
  component: RowCard,
  args: { children: null },
} satisfies Meta<typeof RowCard>

export default meta
type Story = StoryObj<typeof meta>

export const Facts: Story = {
  args: {
    children: (
      <>
        <RowItem
          icon={<LaptopRounded />}
          title="Ce navigateur"
          hint="L3 Info, 4 événements personnels"
        />
        <RowItem
          icon={<CloudOutlined />}
          title="Votre compte"
          hint="Vide pour l’instant"
        />
      </>
    ),
  },
}

export const Actions: Story = {
  args: {
    children: (
      <>
        <RowItem
          icon={<LogoutRounded />}
          title="Se déconnecter"
          onClick={fn()}
        />
        <RowItem
          icon={<DevicesRounded />}
          title="Déconnecter mes autres appareils"
          onClick={fn()}
        />
      </>
    ),
  },
}
