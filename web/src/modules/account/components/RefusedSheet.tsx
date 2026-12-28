import ErrorOutlineRounded from "@mui/icons-material/ErrorOutlineRounded"
import SyncProblemRounded from "@mui/icons-material/SyncProblemRounded"
import { useTranslation } from "react-i18next"
import { ACCOUNT_LIMITS } from "@timecalendar/client-core/limits"
import {
  ResponsiveSheet,
  RowCard,
  RowItem,
} from "@timecalendar/design/components"
import { useWorkspaceStore } from "@/modules/calendar/store/calendarStore"
import { dateText, markLabel, useMarkedDates } from "../business/markedDates"
import { refusalOf, refusedTitle } from "../business/refusedItems"
import { readRefused, useClientList } from "../business/useClientList"
import { ItemHeadingUI } from "./ItemHeadingUI"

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
  const headingOf = ({ kind, record, name }: (typeof items)[number]) => {
    if (kind !== "dateMark") return { name }
    const marked = dates.get(record)
    // A date that is back shows like the others: neither removed nor changed.
    if (!marked?.event || !marked.isHidden)
      return { name: t("compare.dateOfEvent") }
    const day = marked.date?.startsAt ?? null
    return {
      name: marked.event.row.title,
      detail: dateText({ label: markLabel(marked), day }, say, i18n.language),
    }
  }
  return (
    <ResponsiveSheet
      open={open}
      onClose={onClose}
      title={t(refusedTitle(items), { count: items.length })}
      symbol={{ icon: <SyncProblemRounded />, tone: "warning" }}
      width={420}
    >
      <RowCard>
        {items.map((item) => (
          <RowItem
            key={`${item.kind} ${item.record}`}
            icon={<ErrorOutlineRounded />}
            title={<ItemHeadingUI {...headingOf(item)} />}
            hint={t(refusalOf(item, { isMissing: isMissing(item), dates }), {
              limit: ACCOUNT_LIMITS.calendars,
            })}
          />
        ))}
      </RowCard>
    </ResponsiveSheet>
  )
}
