import MailOutlineRounded from "@mui/icons-material/MailOutlineRounded"
import Stack from "@mui/material/Stack"
import type { Meta, StoryObj } from "@storybook/react-vite"
import { ProviderButton } from "./ProviderButton"

const meta = {
  title: "Components/ProviderButton",
  component: ProviderButton,
} satisfies Meta<typeof ProviderButton>

export default meta
type Story = StoryObj<typeof meta>

export const AllWays: Story = {
  render: () => (
    <Stack spacing={3} sx={{ maxWidth: 380 }}>
      <ProviderButton provider="google">Continuer avec Google</ProviderButton>
      <ProviderButton provider="apple">Continuer avec Apple</ProviderButton>
      <ProviderButton icon={<MailOutlineRounded />}>
        Continuer par e-mail
      </ProviderButton>
    </Stack>
  ),
}
