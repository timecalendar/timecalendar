import CheckRounded from "@mui/icons-material/CheckRounded"
import DarkModeRounded from "@mui/icons-material/DarkModeRounded"
import DriveFileRenameOutlineRounded from "@mui/icons-material/DriveFileRenameOutlineRounded"
import ExpandMoreRounded from "@mui/icons-material/ExpandMoreRounded"
import PaletteOutlined from "@mui/icons-material/PaletteOutlined"
import Accordion from "@mui/material/Accordion"
import AccordionDetails from "@mui/material/AccordionDetails"
import AccordionSummary from "@mui/material/AccordionSummary"
import Alert from "@mui/material/Alert"
import Box from "@mui/material/Box"
import Button from "@mui/material/Button"
import Chip from "@mui/material/Chip"
import CircularProgress from "@mui/material/CircularProgress"
import Dialog from "@mui/material/Dialog"
import Divider from "@mui/material/Divider"
import Link from "@mui/material/Link"
import ListItemIcon from "@mui/material/ListItemIcon"
import ListItemText from "@mui/material/ListItemText"
import Menu from "@mui/material/Menu"
import MenuItem from "@mui/material/MenuItem"
import Stack from "@mui/material/Stack"
import Tab from "@mui/material/Tab"
import Tabs from "@mui/material/Tabs"
import TextField from "@mui/material/TextField"
import Typography from "@mui/material/Typography"
import type { Meta, StoryObj } from "@storybook/react-vite"
import { useState } from "react"
import { screen, userEvent } from "storybook/test"

// The stock MUI components as the TimeCalendar theme dresses them.
const meta = {
  title: "Foundations/MUI components",
  parameters: { layout: "padded" },
} satisfies Meta

export default meta
type Story = StoryObj<typeof meta>

export const Buttons: Story = {
  render: () => (
    <Stack spacing={4}>
      <Stack direction="row" spacing={2} useFlexGap sx={{ flexWrap: "wrap" }}>
        <Button variant="contained">Contained</Button>
        <Button variant="outlined">Outlined</Button>
        <Button variant="soft">Soft</Button>
        <Button>Text</Button>
        <Button variant="contained" color="secondary">
          Secondary
        </Button>
      </Stack>
      <Stack direction="row" spacing={2} sx={{ alignItems: "center" }}>
        <Button variant="contained" size="small">
          Small
        </Button>
        <Button variant="contained">Medium</Button>
        <Button variant="contained" size="large">
          Large
        </Button>
        <Button variant="contained" loading>
          Loading
        </Button>
      </Stack>
    </Stack>
  ),
}

export const Inputs: Story = {
  render: () => (
    <Stack spacing={4} sx={{ maxWidth: 360 }}>
      <TextField label="Rechercher un établissement" fullWidth />
      <TextField
        label="URL iCal"
        helperText="Elle se termine souvent par .ics"
        fullWidth
      />
      <TextField
        label="Titre"
        error
        helperText="Donnez un titre à l’événement"
        fullWidth
      />
      <Stack direction="row" spacing={3}>
        <TextField
          type="date"
          label="Date"
          defaultValue="2026-10-14"
          fullWidth
        />
        <TextField type="time" label="Heure" defaultValue="18:30" fullWidth />
      </Stack>
    </Stack>
  ),
}

export const InputsDark: Story = { ...Inputs, globals: { scheme: "dark" } }

/** The line of a field that has the focus is in ink, not in the brand red. */
export const InputFocused: Story = {
  ...Inputs,
  play: ({ canvas }) =>
    userEvent.click(
      canvas.getByRole("textbox", { name: "Rechercher un établissement" }),
    ),
}

export const InputFocusedDark: Story = {
  ...InputFocused,
  globals: { scheme: "dark" },
}

/** An error keeps its red, with a thicker line. */
export const InputErrorFocused: Story = {
  ...Inputs,
  play: ({ canvas }) =>
    userEvent.click(canvas.getByRole("textbox", { name: "Titre" })),
}

export const InputErrorFocusedDark: Story = {
  ...InputErrorFocused,
  globals: { scheme: "dark" },
}

const MENU_ROWS = [
  { label: "Renommer", icon: <DriveFileRenameOutlineRounded /> },
  { label: "Couleur", icon: <PaletteOutlined /> },
]

/** Over a dialog, whose ground is the closest to its own. */
export const Menus: Story = {
  parameters: { layout: "fullscreen" },
  render: function MenuOverDialog() {
    const [anchor, setAnchor] = useState<HTMLElement | null>(null)
    return (
      <Dialog open fullWidth maxWidth="xs" aria-label="L3 Informatique">
        <Box sx={{ height: 300, p: 6 }}>
          <Button
            variant="outlined"
            aria-haspopup="menu"
            onClick={(event) => setAnchor(event.currentTarget)}
          >
            Options
          </Button>
        </Box>
        <Menu
          anchorEl={anchor}
          open={anchor !== null}
          onClose={() => setAnchor(null)}
        >
          {MENU_ROWS.map(({ label, icon }) => (
            <MenuItem key={label}>
              <ListItemIcon>{icon}</ListItemIcon>
              <ListItemText>{label}</ListItemText>
            </MenuItem>
          ))}
          <Divider />
          <MenuItem role="menuitemradio" aria-checked selected>
            <ListItemIcon>
              <DarkModeRounded />
            </ListItemIcon>
            <ListItemText>Sombre</ListItemText>
            <CheckRounded aria-hidden sx={{ ml: 2, color: "accent.fg" }} />
          </MenuItem>
        </Menu>
      </Dialog>
    )
  },
  play: async () => {
    await userEvent.click(await screen.findByRole("button"))
    await screen.findByRole("menu")
  },
}

export const MenusDark: Story = { ...Menus, globals: { scheme: "dark" } }

export const PickedTab: Story = {
  render: () => (
    <Tabs value="school" aria-label="Ajouter un calendrier">
      <Tab value="school" label="Établissement" />
      <Tab value="link" label="Lien iCal" />
    </Tabs>
  ),
}

export const PickedTabDark: Story = {
  ...PickedTab,
  globals: { scheme: "dark" },
}

export const Feedback: Story = {
  render: () => (
    <Stack spacing={3} sx={{ maxWidth: 520 }}>
      <Alert severity="success">Emploi du temps importé.</Alert>
      <Alert severity="info">Actualisé il y a une minute.</Alert>
      <Alert severity="warning">Un cours a été déplacé.</Alert>
      <Alert severity="error">Impossible d’importer ce calendrier.</Alert>
      <Stack direction="row" spacing={2} sx={{ alignItems: "center" }}>
        <CircularProgress size={24} aria-label="Chargement" />
        <Chip label="Chip" />
        <Chip label="Clickable" onClick={() => undefined} />
        <Chip label="Primary" color="primary" />
      </Stack>
    </Stack>
  ),
}

export const AccordionAndLinks: Story = {
  render: () => (
    <Stack spacing={3} sx={{ maxWidth: 560 }}>
      <Accordion>
        <AccordionSummary expandIcon={<ExpandMoreRounded />}>
          <Typography variant="title" component="h3">
            L’application fonctionne-t-elle hors ligne ?
          </Typography>
        </AccordionSummary>
        <AccordionDetails>
          <Typography sx={{ color: "text.secondary" }}>
            Oui, une fois vos cours chargés, vous pouvez consulter votre emploi
            du temps même sans connexion internet.
          </Typography>
        </AccordionDetails>
      </Accordion>
      <Typography>
        Écrivez-nous à{" "}
        <Link href="mailto:hello@timecalendar.app">hello@timecalendar.app</Link>
        .
      </Typography>
    </Stack>
  ),
}
