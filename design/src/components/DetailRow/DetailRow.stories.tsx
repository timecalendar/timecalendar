import AccessTimeRounded from "@mui/icons-material/AccessTimeRounded"
import NotesRounded from "@mui/icons-material/NotesRounded"
import PlaceOutlined from "@mui/icons-material/PlaceOutlined"
import RepeatRounded from "@mui/icons-material/RepeatRounded"
import Stack from "@mui/material/Stack"
import TextField from "@mui/material/TextField"
import Typography from "@mui/material/Typography"
import type { Meta, StoryObj } from "@storybook/react-vite"
import { expect } from "storybook/test"
import { withLargeText } from "../../testing/largeText"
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
    <Stack spacing={4} sx={{ width: 340, maxWidth: "100%" }}>
      <DetailRow {...args}>
        <TextField label="Lieu" size="small" fullWidth />
      </DetailRow>
      <DetailRow {...args} icon={<NotesRounded />}>
        <TextField label="Notes" size="small" fullWidth multiline minRows={2} />
      </DetailRow>
    </Stack>
  ),
}

/** On a small phone with a large text, the fields take the place of the icons. */
export const BesideFieldsWithLargeText: Story = {
  ...BesideFields,
  decorators: [
    (Story) => (
      <div style={{ width: 272 }}>
        <Story />
      </div>
    ),
  ],
  beforeEach: withLargeText,
  play: async ({ canvas, canvasElement }) => {
    for (const icon of canvasElement.querySelectorAll("[data-testid]"))
      await expect(icon).not.toBeVisible()
    await expect(canvas.getByLabelText("Lieu").parentElement!.offsetWidth).toBe(
      272,
    )
  },
}

/** The fields under the first one are about the same thing. */
export const WithGuide: Story = {
  args: { alignTo: "field", hasGuide: true, icon: <RepeatRounded /> },
  render: (args) => (
    <Stack spacing={4} sx={{ width: 340 }}>
      <DetailRow {...args}>
        <Stack spacing={4}>
          <TextField
            label="Répéter"
            size="small"
            fullWidth
            defaultValue="Tous les jeudis"
          />
          <TextField
            label="Jusqu’au"
            size="small"
            fullWidth
            defaultValue="17 décembre 2026"
          />
          <Typography variant="body2">10 événements</Typography>
        </Stack>
      </DetailRow>
      <DetailRow {...args} hasGuide={false} icon={<PlaceOutlined />}>
        <TextField label="Lieu" size="small" fullWidth />
      </DetailRow>
    </Stack>
  ),
}

export const WithGuideInDark: Story = {
  ...WithGuide,
  globals: { scheme: "dark" },
}
