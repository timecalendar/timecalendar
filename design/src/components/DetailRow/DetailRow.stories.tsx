import AccessTimeRounded from "@mui/icons-material/AccessTimeRounded"
import NotesRounded from "@mui/icons-material/NotesRounded"
import PlaceOutlined from "@mui/icons-material/PlaceOutlined"
import Stack from "@mui/material/Stack"
import TextField from "@mui/material/TextField"
import Typography from "@mui/material/Typography"
import type { Meta, StoryObj } from "@storybook/react-vite"
import { DetailRow } from "./DetailRow"

const meta = {
  title: "Components/DetailRow",
  component: DetailRow,
  args: {
    icon: <PlaceOutlined />,
    children: <Typography>Amphi 3, bâtiment B</Typography>,
  },
} satisfies Meta<typeof DetailRow>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {}

/** The icon stays next to the first line of its text. */
export const Several: Story = {
  render: (args) => (
    <Stack spacing={4} sx={{ maxWidth: 340 }}>
      <DetailRow icon={<AccessTimeRounded />}>
        <Typography sx={{ fontWeight: 600 }}>Jeudi 15 octobre 2026</Typography>
        <Typography sx={{ fontWeight: 600 }}>08:00 – 10:00</Typography>
      </DetailRow>
      <DetailRow {...args} />
      <DetailRow icon={<NotesRounded />}>
        <Typography variant="body2">
          Apporter le polycopié du chapitre 3 et la calculatrice. Le contrôle
          continu porte sur les deux derniers cours.
        </Typography>
      </DetailRow>
    </Stack>
  ),
}

export const SeveralInDark: Story = {
  ...Several,
  globals: { scheme: "dark" },
}

/** In a form, the icon is in the middle of its field. */
export const BesideFields: Story = {
  args: { alignTo: "field" },
  render: (args) => (
    <Stack spacing={4} sx={{ width: 340 }}>
      <DetailRow {...args}>
        <TextField label="Lieu" size="small" fullWidth />
      </DetailRow>
      <DetailRow {...args} icon={<NotesRounded />}>
        <TextField label="Notes" size="small" fullWidth multiline minRows={2} />
      </DetailRow>
    </Stack>
  ),
}
