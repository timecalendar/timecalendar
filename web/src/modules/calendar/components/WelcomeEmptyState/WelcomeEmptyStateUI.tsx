import EventRounded from "@mui/icons-material/EventRounded"
import InfoOutlined from "@mui/icons-material/InfoOutlined"
import LinkRounded from "@mui/icons-material/LinkRounded"
import SchoolRounded from "@mui/icons-material/SchoolRounded"
import Box from "@mui/material/Box"
import Stack from "@mui/material/Stack"
import Typography from "@mui/material/Typography"
import type { ReactNode } from "react"
import { useTranslation } from "react-i18next"
import { useAccountScreens } from "@/modules/account/data/accountContext"
import type { AddCalendarTab } from "../../types"
import { ActionCardUI } from "./ActionCardUI"
import { WelcomePreviewUI } from "./WelcomePreviewUI"

export type WelcomeEmptyStateUIProps = {
  onAdd: (tab: AddCalendarTab) => void
  onNewEvent: () => void
  storageStatus: ReactNode
}

/** The first visit: how to bring a timetable in, or start without one. */
export function WelcomeEmptyStateUI({
  onAdd,
  onNewEvent,
  storageStatus,
}: WelcomeEmptyStateUIProps) {
  const { t } = useTranslation("calendar")
  const account = useAccountScreens()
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
              {t("welcome.title")}
            </Typography>
            <Typography sx={{ color: "text.secondary", maxWidth: 520 }}>
              {t("welcome.subtitle")}
            </Typography>
          </Stack>
          <Stack spacing={2.5}>
            <ActionCardUI
              primary
              icon={<SchoolRounded />}
              title={t("welcome.school.title")}
              description={t("welcome.school.description")}
              onClick={() => onAdd("school")}
            />
            <ActionCardUI
              icon={<LinkRounded />}
              title={t("welcome.ical.title")}
              description={t("welcome.ical.description")}
              onClick={() => onAdd("ical")}
            />
            <ActionCardUI
              icon={<EventRounded />}
              title={t("welcome.event.title")}
              description={t("welcome.event.description")}
              onClick={onNewEvent}
            />
            {account && <account.AccountWelcomeLink />}
          </Stack>
          <Stack
            direction="row"
            spacing={1.5}
            sx={{
              alignItems: "flex-start",
              color: "text.secondary",
              maxWidth: 520,
            }}
          >
            <InfoOutlined
              aria-hidden
              sx={{ fontSize: 18, mt: 0.25, flexShrink: 0 }}
            />
            <Typography variant="body2" sx={{ color: "text.secondary" }}>
              {storageStatus}
            </Typography>
          </Stack>
        </Stack>
        <WelcomePreviewUI />
      </Box>
    </Box>
  )
}
