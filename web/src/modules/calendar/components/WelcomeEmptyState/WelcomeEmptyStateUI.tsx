import LinkRounded from "@mui/icons-material/LinkRounded"
import SchoolRounded from "@mui/icons-material/SchoolRounded"
import ShareRounded from "@mui/icons-material/ShareRounded"
import Box from "@mui/material/Box"
import Stack from "@mui/material/Stack"
import Typography from "@mui/material/Typography"
import type { AddCalendarTab } from "../../types"
import { ActionCardUI } from "./ActionCardUI"
import { WelcomePreviewUI } from "./WelcomePreviewUI"

export type WelcomeEmptyStateUIProps = {
  onAdd: (tab: AddCalendarTab) => void
}

/** The first visit: how to bring a timetable in. */
export function WelcomeEmptyStateUI({ onAdd }: WelcomeEmptyStateUIProps) {
  return (
    <Box sx={{ height: "100%", overflowY: "auto" }}>
      <Box
        sx={{
          display: "grid",
          gridTemplateColumns: {
            xs: "1fr",
            md: "minmax(0, 1.1fr) minmax(0, 0.9fr)",
          },
          gap: { xs: 8, md: 12 },
          alignItems: "center",
          maxWidth: 1080,
          mx: "auto",
          px: { xs: 4, md: 8 },
          py: { xs: 8, md: 16 },
        }}
      >
        <Stack spacing={6}>
          <Stack spacing={3}>
            <Typography
              variant="h1"
              component="h1"
              sx={{ fontSize: { xs: "2rem", md: "2.5rem" } }}
            >
              Ajoutez votre emploi du temps
            </Typography>
            <Typography sx={{ color: "text.secondary", maxWidth: 520 }}>
              Choisissez votre établissement ou importez le lien de votre
              calendrier.
            </Typography>
          </Stack>
          <Stack spacing={2.5}>
            <ActionCardUI
              primary
              icon={<SchoolRounded />}
              title="Choisir mon établissement"
              description="Retrouvez votre université et vos groupes."
              onClick={() => onAdd("school")}
            />
            <ActionCardUI
              icon={<LinkRounded />}
              title="Importer un lien iCal"
              description="Collez le lien .ics exporté depuis votre ENT."
              onClick={() => onAdd("ical")}
            />
            <ActionCardUI
              icon={<ShareRounded />}
              title="Ouvrir un lien partagé"
              description="Un camarade vous a envoyé son calendrier."
              onClick={() => onAdd("shared")}
            />
          </Stack>
        </Stack>
        <WelcomePreviewUI />
      </Box>
    </Box>
  )
}
