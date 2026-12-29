import { router } from "expo-router"
import { useTranslation } from "react-i18next"
import { StyleSheet, View } from "react-native"

import { Button, ThemedText } from "@/design"
import {
  markRefreshProblemsRead,
  useRefreshProblems,
  type UserCalendar,
} from "@/features/calendar-sources/data"
import { Spacing } from "@/theme"

import { useStoppedCalendarTexts } from "./texts"

/**
 * What Home says about the calendars that can no longer be refreshed: one sentence,
 * until the student reads it. Then their page and the list still say it.
 */
export function HomeStoppedCalendars({
  calendars,
}: {
  calendars: readonly UserCalendar[]
}) {
  const { t } = useTranslation()
  const problems = useRefreshProblems()
  const getTexts = useStoppedCalendarTexts()
  const unread = calendars.filter(
    ({ id, visible, unavailableSince, awaitingClasses }) =>
      visible &&
      !awaitingClasses &&
      !unavailableSince &&
      problems.get(id)?.isRead === false,
  )
  const [first] = unread
  if (!first) return null

  const isAlone = unread.length === 1
  const line = getTexts(first, calendars, problems)?.line
  const close = () => markRefreshProblemsRead(unread.map(({ id }) => id))
  const view = () => {
    close()
    if (isAlone)
      router.push({
        pathname: "/user-calendars/[id]",
        params: { id: first.id },
      })
    else router.push("/user-calendars")
  }
  return (
    <View testID="home-stopped-calendars">
      <ThemedText type="callout">
        {isAlone
          ? line
          : t("userCalendars.stopped.several", { count: unread.length })}
      </ThemedText>
      <View style={styles.actions}>
        <Button
          variant="text"
          size="small"
          label={t("userCalendars.stopped.view")}
          accessibilityLabel={t("userCalendars.stopped.viewLabel", {
            count: unread.length,
          })}
          onPress={view}
          testID="home-stopped-calendars-view"
        />
        <Button
          variant="text"
          size="small"
          label={t("userCalendars.stopped.close")}
          accessibilityLabel={t("userCalendars.stopped.closeLabel")}
          onPress={close}
          testID="home-stopped-calendars-close"
        />
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  // The labels line up with the sentence above, not with their own padding.
  actions: {
    flexDirection: "row",
    flexWrap: "wrap",
    marginStart: -Spacing.two,
    gap: Spacing.two,
  },
})
