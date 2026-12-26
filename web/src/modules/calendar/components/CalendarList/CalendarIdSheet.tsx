import Stack from "@mui/material/Stack"
import Typography from "@mui/material/Typography"
import { useTranslation } from "react-i18next"
import { AppButton, ResponsiveSheet } from "@timecalendar/design/components"
import { useCopy } from "@/lib/useCopy"
import { CONTACT_EMAIL } from "@/modules/privacy-policy/constants"

/** A calendar as its student names it and as the server knows it. */
export type IdentifiedCalendar = {
  name: string
  /** The server's id. Never the token, which gives access to the calendar. */
  serverId: string
}

export type CalendarIdSheetProps = {
  /** Null while the sheet is closed. */
  calendar: IdentifiedCalendar | null
  onClose: () => void
}

const mailto = (subject: string, body: string) =>
  `mailto:${CONTACT_EMAIL}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`

/** The id to send us to ask that our copy of a calendar be deleted. */
export function CalendarIdSheet({ calendar, onClose }: CalendarIdSheetProps) {
  const { t } = useTranslation("calendar")
  const copy = useCopy()
  return (
    <ResponsiveSheet
      open={calendar !== null}
      onClose={onClose}
      width={420}
      title={
        calendar && t("calendarList.idSheet.title", { name: calendar.name })
      }
      actions={
        calendar && (
          <>
            <AppButton
              variant="text"
              href={mailto(
                t("calendarList.idSheet.mailSubject"),
                t("calendarList.idSheet.mailBody", { id: calendar.serverId }),
              )}
            >
              {t("calendarList.idSheet.email")}
            </AppButton>
            <AppButton
              onClick={() =>
                void copy(calendar.serverId, {
                  success: t("calendarList.idSheet.copied"),
                  error: t("calendarList.idSheet.copyFailed"),
                })
              }
            >
              {t("calendarList.idSheet.copy")}
            </AppButton>
          </>
        )
      }
    >
      {calendar && (
        <Stack spacing={3}>
          <Typography sx={{ color: "text.secondary" }}>
            {t("calendarList.idSheet.body", { email: CONTACT_EMAIL })}
          </Typography>
          <Typography
            variant="code"
            component="p"
            sx={{
              p: 3,
              borderRadius: "10px",
              bgcolor: "bg.sunken",
              overflowWrap: "anywhere",
              userSelect: "all",
            }}
          >
            {calendar.serverId}
          </Typography>
        </Stack>
      )}
    </ResponsiveSheet>
  )
}
