import { Stack, useRouter } from "expo-router"
import { useTranslation } from "react-i18next"
import { StyleSheet, View } from "react-native"

import {
  FloatingAction,
  NativeList,
  NativeListRow,
  NativeListSection,
  useHeaderActions,
} from "@/components/chrome"
import { RootPage, StatusView } from "@/design"
import {
  effectiveCalendarName,
  useRefreshProblems,
  useUserCalendars,
  useUserCalendarsLoaded,
} from "@/features/calendar-sources/data"

const addIcon = { ios: "plus", android: "add" } as const

export function UserCalendarsScreen() {
  const { t } = useTranslation()
  const router = useRouter()
  const calendars = useUserCalendars()
  const loaded = useUserCalendarsLoaded()
  const problems = useRefreshProblems()
  const addCalendar = () =>
    router.push({
      pathname: "/onboarding/school",
      params: { source: "calendar-management" },
    })
  const headerActions = useHeaderActions({
    right: [
      {
        icon: addIcon,
        accessibilityLabel: t("userCalendars.add"),
        testID: "user-calendars-add",
        platform: "ios",
        onPress: addCalendar,
      },
    ],
  })

  return (
    <>
      <Stack.Screen
        options={{
          title: t("userCalendars.title"),
          headerBackButtonDisplayMode: "minimal",
          ...headerActions,
        }}
      />
      <View style={styles.fill}>
        {/* useLiveQuery starts empty and settles async, so rendering the empty
          state before `loaded` would flash and false-announce "no calendars". */}
        {!loaded ? null : calendars.length === 0 ? (
          <RootPage testID="user-calendars-content" lane="standard">
            <StatusView
              kind="empty"
              presentation="screen"
              symbol={{
                ios: "calendar.badge.plus",
                android: "calendar_add_on",
              }}
              title={t("userCalendars.emptyTitle")}
              caption={t("userCalendars.empty")}
              testID="user-calendars-empty"
              action={{
                label: t("userCalendars.add"),
                testID: "user-calendars-empty-add",
                onPress: addCalendar,
              }}
            />
          </RootPage>
        ) : (
          <NativeList reservesFloatingAction>
            <NativeListSection
              footer={t("userCalendars.listFooter")}
              testID="user-calendars-list"
            >
              {calendars.map((calendar) => {
                const name = effectiveCalendarName(
                  calendar.name,
                  t("userCalendars.namePlaceholder"),
                )
                // A blank stored school name reads as none, as on the detail
                // page: never an empty subtitle or a dangling ", " (G3-Mi6).
                const schoolName = calendar.schoolName?.trim()
                const school =
                  schoolName === undefined || schoolName === ""
                    ? t("userCalendars.personalSubtitle")
                    : schoolName
                const values = { name, school }
                // What is wrong with it takes the place of its school.
                const [subtitle, accessibilityLabel] = calendar.unavailableSince
                  ? [
                      t("userCalendars.missing.message"),
                      t("userCalendars.missing.rowLabel", values),
                    ]
                  : problems.has(calendar.id)
                    ? [
                        t("userCalendars.stopped.row"),
                        t("userCalendars.stopped.rowLabel", values),
                      ]
                    : [school, t("userCalendars.rowLabel", values)]
                return (
                  <NativeListRow
                    key={calendar.id}
                    kind="navigation"
                    href={{
                      pathname: "/user-calendars/[id]",
                      params: { id: calendar.id },
                    }}
                    label={name}
                    subtitle={subtitle}
                    value={t(
                      calendar.visible
                        ? "userCalendars.shown"
                        : "userCalendars.hidden",
                    )}
                    accessibilityLabel={accessibilityLabel}
                    hint={t("userCalendars.rowHint")}
                    testID={`user-calendar-row-${calendar.id}`}
                  />
                )
              })}
            </NativeListSection>
          </NativeList>
        )}
        <FloatingAction
          icon={addIcon}
          label={t("userCalendars.add")}
          testID="user-calendars-add"
          onPress={addCalendar}
        />
      </View>
    </>
  )
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
})
