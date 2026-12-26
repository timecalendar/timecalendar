import Stack from "@mui/material/Stack"
import Typography from "@mui/material/Typography"
import { useTranslation } from "react-i18next"
import { ACCOUNT_LIMITS } from "@timecalendar/client-core/limits"
import { ResponsiveSheet } from "@timecalendar/design/components"
import { useWorkspaceStore } from "@/modules/calendar/store/calendarStore"
import { refusalOf, refusedTitle } from "../business/refusedItems"
import { readRefused, useClientList } from "../business/useClientList"

export type RefusedSheetProps = { open: boolean; onClose: () => void }

/** The items the account refused, by name. */
export function RefusedSheet({ open, onClose }: RefusedSheetProps) {
  const { t } = useTranslation(["account", "calendar"])
  const items = useClientList(readRefused)
  const calendars = useWorkspaceStore((state) => state.calendars)
  const isMissing = ({ kind, record }: (typeof items)[number]) =>
    kind === "calendar" &&
    calendars.some(({ id, missingAt }) => id === record && missingAt)
  return (
    <ResponsiveSheet
      open={open}
      onClose={onClose}
      title={t(refusedTitle(items), { count: items.length })}
      width={420}
    >
      <Stack component="ul" spacing={3} sx={{ listStyle: "none", m: 0, p: 0 }}>
        {items.map((item) => (
          <li key={`${item.kind} ${item.record}`}>
            <Typography
              component="h3"
              variant="label"
              sx={{ overflowWrap: "anywhere" }}
            >
              {item.kind === "dateMark" ? t("compare.dateOfEvent") : item.name}
            </Typography>
            <Typography>
              {t(refusalOf(item, isMissing(item)), {
                limit: ACCOUNT_LIMITS.calendars,
              })}
            </Typography>
          </li>
        ))}
      </Stack>
    </ResponsiveSheet>
  )
}
