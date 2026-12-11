import EventBusyRounded from "@mui/icons-material/EventBusyRounded"
import Stack from "@mui/material/Stack"
import { useTranslation } from "react-i18next"
import { EmptyState } from "@/design/components"
import { ButtonLink } from "@/modules/shared/components/RouterLink"
import { StateShellUI } from "./StateShellUI"

/** The link points to no timetable: an invalid, unknown or expired token. */
export function PublicTimetableNotFoundUI() {
  const { t } = useTranslation("publicCalendar")
  return (
    <StateShellUI>
      <EmptyState
        icon={<EventBusyRounded />}
        titleComponent="h1"
        title={t("notFound.title")}
        description={t("notFound.description")}
        action={
          <Stack
            direction={{ xs: "column", sm: "row" }}
            spacing={2}
            sx={{ alignItems: "center" }}
          >
            <ButtonLink to="/app" forward>
              {t("notFound.openWebApp")}
            </ButtonLink>
            <ButtonLink to="/ecoles" variant="outlined">
              {t("notFound.findSchool")}
            </ButtonLink>
          </Stack>
        }
      />
    </StateShellUI>
  )
}
