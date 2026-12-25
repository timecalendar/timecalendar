import type { RefusedItem } from "@timecalendar/client-core/sync"
import { type Href, Stack } from "expo-router"
import { useTranslation } from "react-i18next"
import { ScrollView } from "react-native"

import {
  headerScrollProps,
  pageContentInsets,
  RootPage,
  ThemedText,
} from "@/design"
import { useRefused } from "@/features/account/data/use-client-list"
import { RefusedRows } from "@/features/account/ui/shared/refused-rows"
import { personalEventFormRoute } from "@/features/calendar/data/routes"
import { subjectEditorRoute } from "@/features/subject-customization/ui/routes"

/** Where the item is edited. A long key was replaced by a print of it. */
function getEditor({ kind, record }: RefusedItem): Href | null {
  if (kind === "personalEvent") return personalEventFormRoute({ uid: record })
  if (kind === "subject" && !record.startsWith("sha256:"))
    return subjectEditorRoute(record)
  return kind === "task" ? "/tasks" : null
}

/** The page behind [View]. */
export function RefusedContent() {
  const { t } = useTranslation()
  const items = useRefused()
  return (
    <>
      <Stack.Screen options={{ title: t("account.trouble.refused.title") }} />
      <RootPage
        surface="grouped"
        lane="readable"
        scrollsUnderHeader
        testID="account-refused-page"
      >
        {({ laneStyle }) => (
          <ScrollView
            {...headerScrollProps(true)}
            contentContainerStyle={[laneStyle, pageContentInsets()]}
          >
            {items === null ? null : items.length === 0 ? (
              <ThemedText>{t("account.trouble.nothingRefused")}</ThemedText>
            ) : (
              <RefusedRows
                items={items}
                getHref={getEditor}
                testID="account-refused"
              />
            )}
          </ScrollView>
        )}
      </RootPage>
    </>
  )
}
