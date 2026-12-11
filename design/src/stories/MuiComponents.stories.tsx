import ExpandMoreRounded from "@mui/icons-material/ExpandMoreRounded"
import Accordion from "@mui/material/Accordion"
import AccordionDetails from "@mui/material/AccordionDetails"
import AccordionSummary from "@mui/material/AccordionSummary"
import Alert from "@mui/material/Alert"
import Button from "@mui/material/Button"
import Chip from "@mui/material/Chip"
import CircularProgress from "@mui/material/CircularProgress"
import Link from "@mui/material/Link"
import Stack from "@mui/material/Stack"
import TextField from "@mui/material/TextField"
import Typography from "@mui/material/Typography"
import type { Meta, StoryObj } from "@storybook/react-vite"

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
    </Stack>
  ),
}

export const Feedback: Story = {
  render: () => (
    <Stack spacing={3} sx={{ maxWidth: 520 }}>
      <Alert severity="success">Emploi du temps importé.</Alert>
      <Alert severity="info">Synchronisé il y a une minute.</Alert>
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
            Oui, une fois vos cours synchronisés, vous pouvez consulter votre
            emploi du temps même sans connexion internet.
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
