import { Stack, useLocalSearchParams, useRouter } from "expo-router"
import { useState } from "react"
import { useTranslation } from "react-i18next"
import { AccessibilityInfo, Alert } from "react-native"

import {
  NativeList,
  NativeListAlert,
  NativeListRow,
  NativeListSection,
  NativeListSwitchRow,
} from "@/components/chrome"
import { haptics } from "@/design"
import { useAccount } from "@/features/account/data/account-context"
import { isSignedIn } from "@/features/account/data/is-signed-in"
import {
  effectiveCalendarName,
  useUserCalendarActions,
  useUserCalendars,
} from "@/features/calendar-sources/data"
import { countTasksOnlyOn } from "@/features/event-checklists/data"

import { RenameCalendarDialog } from "./rename-calendar-dialog"
import { DetailNotices, useDetailNotices } from "./stopped/detail-notices"
import {
  useVisibilityController,
  visibleFromOperation,
} from "./visibility-controller"

export function UserCalendarDetailScreen() {
  const { t } = useTranslation()
  const router = useRouter()
  const { id } = useLocalSearchParams<{ id: string }>()
  const calendars = useUserCalendars()
  const { setVisible, remove, failed } = useUserCalendarActions()
  const visibility = useVisibilityController(calendars, setVisible)
  const { state: account } = useAccount()
  const [renaming, setRenaming] = useState(false)
  const calendar = calendars.find((candidate) => candidate.id === id)
  const notices = useDetailNotices(calendar, calendars)
  const { isMissing, needsNewLink } = notices
  // A rename goes through the server: the open dialog closes, and stays closed.
  if (isMissing && renaming) setRenaming(false)

  // Before the read settles, and behind the pop after a delete, the page is
  // empty; an explicit blank title keeps the route name out of the header.
  if (!calendar) {
    return (
      <>
        <Stack.Screen options={{ title: "" }} />
        <NativeList />
      </>
    )
  }

  const name = effectiveCalendarName(
    calendar.name,
    t("userCalendars.namePlaceholder"),
  )
  const isVisible = visibleFromOperation(
    calendar.visible,
    visibility.operationFor(calendar.id),
  )

  // The success announce and pop are gated on the resolved write so a failed
  // delete keeps the page and its accessible failure alert mounted.
  const confirmDelete = () => {
    const tasks = countTasksOnlyOn(calendar.id)
    const sentences = [
      isSignedIn(account)
        ? t("userCalendars.delete.everywhere")
        : t(
            needsNewLink
              ? "userCalendars.delete.deadLink"
              : "userCalendars.delete.message",
            { name },
          ),
      ...(tasks > 0 ? [t("userCalendars.delete.tasks", { count: tasks })] : []),
    ]
    const hide = {
      text: t("userCalendars.delete.hide"),
      onPress: () => visibility.toggle(calendar.id, false),
    }
    Alert.alert(
      t("userCalendars.delete.title", { name }),
      sentences.join(" "),
      [
        // First: Android puts it alone on the left, away from "Delete".
        ...(isVisible ? [hide] : []),
        { text: t("common.cancel"), style: "cancel" },
        {
          text: t("userCalendars.delete.confirm"),
          style: "destructive",
          onPress: async () => {
            haptics.warning()
            if (await remove(calendar.id)) {
              AccessibilityInfo.announceForAccessibility(
                t("userCalendars.deleted", { name }),
              )
              router.back()
            }
          },
        },
      ],
    )
  }

  const deleteRow = (
    <NativeListRow
      kind="action"
      destructive
      label={t("userCalendars.delete.row")}
      onPress={confirmDelete}
      testID="user-calendar-delete"
    />
  )

  return (
    <>
      <Stack.Screen
        options={{ title: name, headerBackButtonDisplayMode: "minimal" }}
      />
      <NativeList>
        {failed ? (
          <NativeListAlert
            title={t("userCalendars.errorTitle")}
            message={t("userCalendars.error")}
            testID="user-calendars-write-error"
            messageTestID="user-calendars-write-error-message"
          />
        ) : null}
        <DetailNotices
          calendar={calendar}
          name={name}
          notices={notices}
          deleteRow={deleteRow}
        />
        <NativeListSection testID="user-calendar-details">
          {isMissing ? (
            // A rename goes through the server, which no longer has it.
            <NativeListRow
              kind="value"
              label={t("userCalendars.detail.name")}
              value={name}
              testID="user-calendar-name"
            />
          ) : (
            <NativeListRow
              kind="action"
              label={t("userCalendars.detail.name")}
              value={name}
              hint={t("userCalendars.rename.title")}
              // A pencil marks the one editable row, apart from the read-only
              // School value below it.
              accessory="edit"
              onPress={() => setRenaming(true)}
              testID="user-calendar-rename"
            />
          )}
          {calendar.schoolName ? (
            <NativeListRow
              kind="value"
              label={t("userCalendars.detail.school")}
              value={calendar.schoolName}
              testID="user-calendar-school"
            />
          ) : null}
        </NativeListSection>
        <NativeListSection footer={t("userCalendars.visibilityFooter")}>
          <NativeListSwitchRow
            label={t("userCalendars.visibilityShort")}
            value={isVisible}
            onValueChange={(visible) => visibility.toggle(calendar.id, visible)}
            testID={`user-calendar-visibility-row-${calendar.id}`}
            switchTestID={`user-calendar-visibility-${calendar.id}`}
          />
        </NativeListSection>
        {isMissing || needsNewLink ? null : (
          <NativeListSection>{deleteRow}</NativeListSection>
        )}
      </NativeList>
      {renaming ? (
        <RenameCalendarDialog
          calendar={calendar}
          onClose={() => setRenaming(false)}
        />
      ) : null}
    </>
  )
}
