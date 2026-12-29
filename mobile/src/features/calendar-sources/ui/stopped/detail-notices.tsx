import { useRouter } from "expo-router"
import { type ReactNode, useEffect } from "react"
import { useTranslation } from "react-i18next"

import {
  NativeListAlert,
  NativeListRow,
  NativeListSection,
} from "@/components/chrome"
import {
  markRefreshProblemsRead,
  useRefreshProblems,
  type UserCalendar,
} from "@/features/calendar-sources/data"

import { useStoppedCalendarTexts } from "./texts"

/**
 * What the page of a calendar says when it gets no new class: the server no longer has
 * it, or can no longer refresh it. Then `deleteRow` comes beside the way to add it again,
 * else it stays at the end of the page. Opened, Home does not say it again.
 */
export function useDetailNotices(
  calendar: UserCalendar | undefined,
  calendars: readonly UserCalendar[],
) {
  const problems = useRefreshProblems()
  const getTexts = useStoppedCalendarTexts()
  const isMissing = calendar?.unavailableSince !== undefined
  const problem = calendar && !isMissing ? problems.get(calendar.id) : undefined
  const unreadId = problem?.isRead === false ? calendar?.id : undefined
  useEffect(() => {
    if (unreadId) markRefreshProblemsRead([unreadId])
  }, [unreadId])

  return {
    isMissing,
    stopped: calendar ? getTexts(calendar, calendars, problems) : null,
    needsNewLink: problem?.needsNewLink === true,
  }
}

export function DetailNotices({
  calendar,
  name,
  notices: { isMissing, stopped, needsNewLink },
  deleteRow,
}: {
  calendar: UserCalendar
  name: string
  notices: ReturnType<typeof useDetailNotices>
  deleteRow: ReactNode
}) {
  const { t } = useTranslation()
  const router = useRouter()
  const addAgain = () =>
    router.push({
      pathname: "/onboarding/school",
      params: {
        source: "calendar-management",
        missingSubscription: calendar.subscriptionId,
        school: calendar.schoolId,
      },
    })

  if (isMissing)
    return (
      <>
        <NativeListAlert
          title={t("userCalendars.missing.message")}
          message={t(
            calendar.awaitingClasses
              ? "userCalendars.missing.notDownloaded"
              : "userCalendars.missing.classes",
          )}
          testID="user-calendar-missing"
          messageTestID="user-calendar-missing-message"
        />
        <NativeListSection footer={t("userCalendars.missing.footer")}>
          <NativeListRow
            kind="action"
            label={t("userCalendars.missing.addAgain")}
            accessibilityLabel={t("userCalendars.missing.addAgainLabel", {
              name,
            })}
            onPress={addAgain}
            testID="user-calendar-add-again"
          />
          {deleteRow}
        </NativeListSection>
      </>
    )
  if (!stopped) return null
  return (
    <>
      <NativeListAlert
        tone="notice"
        title={stopped.title}
        message={
          calendar.awaitingClasses && !needsNewLink
            ? t("userCalendars.stopped.waiting")
            : stopped.message
        }
        testID="user-calendar-stopped"
        messageTestID="user-calendar-stopped-message"
      />
      {needsNewLink ? (
        <NativeListSection footer={t("userCalendars.stopped.footer")}>
          <NativeListRow
            kind="action"
            label={t("userCalendars.stopped.newLink")}
            accessibilityLabel={t("userCalendars.stopped.newLinkLabel", {
              name,
            })}
            onPress={addAgain}
            testID="user-calendar-new-link"
          />
          {deleteRow}
        </NativeListSection>
      ) : null}
    </>
  )
}
