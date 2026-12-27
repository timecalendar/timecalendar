import { router, Stack, useLocalSearchParams } from "expo-router"
import { useTranslation } from "react-i18next"
import { Platform, StyleSheet, View } from "react-native"

import { SheetHeader } from "@/components/chrome"
import { RootPage, StatusView } from "@/design"
import {
  eventDayFromParam,
  eventKey,
  eventUidFromParam,
  resolveLocale,
} from "@/features/calendar/data"
import { isReadOnly } from "@/features/personal-events/data"
import {
  type EventToEdit,
  useEventToEdit,
} from "@/features/personal-events/form"
import { useDisplayZone } from "@/features/settings/prefs"
import { PageRhythm } from "@/theme"

import { PersonalEventEditor } from "./personal-event-editor"

type FormParams = {
  uid?: string | string[]
  day?: string | string[]
  origin?: string | string[]
  prefillTitle?: string | string[]
  prefillDay?: string | string[]
}

function firstParam(param: string | string[] | undefined): string | undefined {
  const raw = Array.isArray(param) ? param[0] : param
  return raw !== undefined && raw.length > 0 ? raw : undefined
}

const formSurface = () => (Platform.OS === "ios" ? "sheet" : "plain")

/** On Android the title of the event is the headline of the form, and the bar has none. */
function barTitle(title: string, hasForm: boolean) {
  return Platform.OS === "android" && hasForm
    ? { title, headerTitle: "" }
    : { title }
}

type Blocked = Exclude<EventToEdit["status"], "idle" | "found"> | "read-only"

/**
 * Why there is nothing to edit. The editor mounts only with what it edits (G3-M11):
 * create mode, or the resolved event. Mounted while loading, or for a deleted uid, its
 * Save would mint a NEW event (a silent duplicate) and the prefill would remount it.
 */
function readBlocked({ status, event }: EventToEdit): Blocked | undefined {
  if (event && isReadOnly(event)) return "read-only"
  return status === "idle" || status === "found" ? undefined : status
}

export default function PersonalEventFormScreen() {
  const { i18n, t } = useTranslation()
  const locale = resolveLocale(i18n.language)
  const displayZone = useDisplayZone()
  const params = useLocalSearchParams<FormParams>()
  // The uid travels encoded (G3-C4 — RFC 5545 UIDs hold `/`, `?`, `#`, `%`);
  // `origin=event-details` marks an edit opened from event details (G3-M10).
  const uid = eventUidFromParam(params.uid)
  const day = eventDayFromParam(params.day)
  const origin = firstParam(params.origin)
  const rawPrefillTitle = firstParam(params.prefillTitle)?.trim()
  const prefillTitle =
    uid === undefined &&
    rawPrefillTitle !== undefined &&
    rawPrefillTitle.length > 0
      ? rawPrefillTitle
      : undefined
  const prefillDay =
    uid === undefined ? firstParam(params.prefillDay) : undefined
  const prefill =
    prefillTitle !== undefined || prefillDay !== undefined
      ? { title: prefillTitle, dayKey: prefillDay }
      : undefined
  const editorKey =
    uid !== undefined
      ? `edit:${eventKey({ uid, day })}`
      : `create:${prefillTitle ?? ""}:${prefillDay ?? ""}`
  const toEdit = useEventToEdit(uid, day)
  const blocked = readBlocked(toEdit)
  const editable = blocked === undefined

  return (
    <>
      <Stack.Screen
        options={barTitle(
          uid === undefined
            ? t("personalEvents.form.createTitle")
            : t("personalEvents.form.editTitle"),
          editable,
        )}
      />
      {editable ? null : (
        // The editor brings its own Cancel / Save; a status page still needs
        // a way out of the modal.
        <SheetHeader
          testID="personal-event"
          cancel={{
            label: t("personalEvents.form.cancel"),
            onPress: () => router.back(),
          }}
        />
      )}
      <RootPage
        scrollsUnderHeader={editable}
        surface={formSurface()}
        lane="readable"
        testID="personal-event-form-layout-owner"
      >
        {(layout) =>
          blocked === undefined ? (
            <PersonalEventEditor
              key={editorKey}
              existing={toEdit.event}
              prefill={prefill}
              openedFromEventDetails={origin === "event-details"}
              locale={locale}
              displayZone={displayZone}
            />
          ) : (
            <View
              testID="personal-event-form-status-lane"
              style={[layout.laneStyle, styles.statusLane]}
            >
              <PersonalEventFormStatus status={blocked} />
            </View>
          )
        }
      </RootPage>
    </>
  )
}

function PersonalEventFormStatus({ status }: { status: Blocked }) {
  const { t } = useTranslation()
  const back = {
    label: t("personalEvents.form.goBack"),
    onPress: () => router.back(),
    testID: "personal-event-form-go-back",
  }

  if (status === "loading") {
    return (
      <StatusView
        kind="loading"
        presentation="screen"
        title={t("personalEvents.form.loading")}
        testID="personal-event-form-loading"
      />
    )
  }
  if (status === "not-found") {
    return (
      <StatusView
        kind="empty"
        presentation="screen"
        symbol={{
          ios: "calendar.badge.exclamationmark",
          android: "event_busy",
        }}
        title={t("personalEvents.form.notFound")}
        action={back}
        testID="personal-event-form-not-found"
      />
    )
  }
  if (status === "read-only") {
    return (
      <StatusView
        kind="empty"
        presentation="screen"
        symbol={{ ios: "repeat", android: "repeat" }}
        title={t("personalEvents.repeat.unknown")}
        action={back}
        testID="personal-event-form-read-only"
      />
    )
  }
  return (
    <StatusView
      kind="error"
      presentation="screen"
      title={t("errors.loadTitle")}
      caption={t("personalEvents.form.loadFailed")}
      action={back}
      testID="personal-event-form-load-error"
    />
  )
}

const styles = StyleSheet.create({
  statusLane: {
    flex: 1,
    paddingTop: PageRhythm.contentTop,
  },
})
