import Stack from "@mui/material/Stack"
import Typography from "@mui/material/Typography"
import { useTranslation } from "react-i18next"
import { ACCOUNT_LIMITS } from "@timecalendar/client-core/limits"
import { ResponsiveSheet } from "@timecalendar/design/components"
import { useWorkspaceStore } from "@/modules/calendar/store/calendarStore"
import { dateText, markLabel, useMarkedDates } from "../business/markedDates"
import { refusalOf, refusedTitle } from "../business/refusedItems"
import { readRefused, useClientList } from "../business/useClientList"

export type RefusedSheetProps = { open: boolean; onClose: () => void }

/** The items the account refused, by name. */
export function RefusedSheet({ open, onClose }: RefusedSheetProps) {
  const { t, i18n } = useTranslation(["account", "calendar"])
  const { t: say } = useTranslation("account")
  const items = useClientList(readRefused)
  const dates = useMarkedDates()
  const calendars = useWorkspaceStore((state) => state.calendars)
  const isMissing = ({ kind, record }: (typeof items)[number]) =>
    kind === "calendar" &&
    calendars.some(({ id, missingAt }) => id === record && missingAt)
  const nameOf = ({ kind, record, name }: (typeof items)[number]) => {
    if (kind !== "dateMark") return name
    const marked = dates.get(record)
    // A date that is back shows like the others: neither removed nor changed.
    if (!marked?.event || !marked.isHidden) return t("compare.dateOfEvent")
    const said = {
      label: markLabel(marked),
      day: marked.date?.startsAt ?? null,
    }
    return `${marked.event.row.title} · ${dateText(said, say, i18n.language)}`
  }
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
              {nameOf(item)}
            </Typography>
            <Typography>
              {t(refusalOf(item, { isMissing: isMissing(item), dates }), {
                limit: ACCOUNT_LIMITS.calendars,
              })}
            </Typography>
          </li>
        ))}
      </Stack>
    </ResponsiveSheet>
  )
}
