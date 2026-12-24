import type { RefusedItem } from "@timecalendar/client-core/sync"
import type { Href } from "expo-router"
import { useTranslation } from "react-i18next"

import { ListRow, ListSection } from "@/design"
import { isTooLong } from "@/features/account/data/refused"

/** The items the account refused, by name, and what the student can do. */
export function RefusedRows({
  items,
  getHref,
  testID,
}: {
  items: readonly RefusedItem[]
  /** Where the item is edited, when it has such a place. */
  getHref?: (item: RefusedItem) => Href | null
  testID: string
}) {
  const { t } = useTranslation()
  return (
    <ListSection>
      {items.map((item) => {
        const row = {
          label: item.name,
          subtitle: isTooLong(item)
            ? t("account.leaving.refused.tooLong")
            : t("account.trouble.notSynced"),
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
