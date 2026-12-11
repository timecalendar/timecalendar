import EventBusyRounded from "@mui/icons-material/EventBusyRounded"
import Stack from "@mui/material/Stack"
import { EmptyState } from "@/design/components"
import { ButtonLink } from "@/modules/shared/components/RouterLink"
import { StateShellUI } from "./StateShellUI"

/** The link points to no timetable: an invalid, unknown or expired token. */
export function PublicTimetableNotFoundUI() {
  return (
    <StateShellUI>
      <EmptyState
        icon={<EventBusyRounded />}
        titleComponent="h1"
        title="Emploi du temps introuvable"
        description="Ce lien de partage n’existe pas ou a expiré. Demandez un nouveau lien à la personne qui vous l’a envoyé, ou retrouvez l’emploi du temps de votre école."
        action={
          <Stack
            direction={{ xs: "column", sm: "row" }}
            spacing={2}
            sx={{ alignItems: "center" }}
          >
            <ButtonLink to="/app" forward>
              Ouvrir l’app web
            </ButtonLink>
            <ButtonLink to="/ecoles" variant="outlined">
              Trouver mon école
            </ButtonLink>
          </Stack>
        }
      />
    </StateShellUI>
  )
}
