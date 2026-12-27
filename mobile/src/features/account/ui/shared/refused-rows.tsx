import type { RefusedItem } from "@timecalendar/client-core/sync"
import type { Href } from "expo-router"
import { useTranslation } from "react-i18next"

import { ListRow, ListSection } from "@/design"
import { getRefusedText } from "@/features/account/data/refused"
import { resolveLocale } from "@/features/calendar/data"
import { type MarkedDay, useMarkedDays } from "@/features/personal-events/data"
import { useDisplayZone } from "@/features/settings/prefs"

import { getMarkText } from "./mark-text"

type RefusedRowsProps = {
  items: readonly RefusedItem[]
  /** Where the item is edited, when it has such a place. */
  getHref?: (item: RefusedItem) => Href | null
  testID: string
}

const isMark = ({ kind }: RefusedItem) => kind === "dateMark"
const NO_DAYS: ReadonlyMap<string, MarkedDay> = new Map()

/** The items the account refused, by name, and what the student can do. */
export function RefusedRows(props: RefusedRowsProps) {
  // The events are read only to name a date.
  return props.items.some(isMark) ? (
    <RowsWithDates {...props} />
  ) : (
    <Rows {...props} markedDays={NO_DAYS} />
  )
}

function RowsWithDates(props: RefusedRowsProps) {
  return <Rows {...props} markedDays={useMarkedDays()} />
}

function Rows({
  items,
  getHref,
  testID,
  markedDays,
}: RefusedRowsProps & { markedDays: ReadonlyMap<string, MarkedDay> }) {
  const { t, i18n } = useTranslation()
  const format = {
    t,
    locale: resolveLocale(i18n.language),
    zone: useDisplayZone(),
  }
  /** Its name and, for a date, what happened to it. */
  const getTexts = (item: RefusedItem): { label: string; said?: string } => {
    if (!isMark(item)) return { label: item.name }
    const marked = markedDays.get(item.record)
    // A date that is back shows like the others: neither removed nor changed.
    if (!marked?.isHidden || marked.name === null)
      return { label: t("account.joining.dateOfEvent") }
    const what = marked.isReplaced ? "changed" : "removed"
    return {
      label: marked.name,
      said: getMarkText({ what, day: marked.startsAt }, format),
    }
  }
  return (
    <ListSection>
      {items.map((item) => {
        const { label, said } = getTexts(item)
        const refused = t(getRefusedText(item, markedDays.get(item.record)))
        const row = {
          label,
          subtitle: said ?? refused,
          details: said ? [refused] : undefined,
          testID: `${testID}-${item.record}`,
        }
        const href = getHref?.(item)
        const key = `${item.kind} ${item.record}`
        return href ? (
          <ListRow key={key} {...row} href={href} trailing="chevron" />
        ) : (
          <ListRow key={key} {...row} />
        )
      })}
    </ListSection>
  )
}
