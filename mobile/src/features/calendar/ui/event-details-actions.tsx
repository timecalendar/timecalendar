import { normalizeSubjectKey } from "@timecalendar/client-core/subjects"
import { Stack, useRouter } from "expo-router"
import { useRef } from "react"
import { useTranslation } from "react-i18next"
import { Alert, Platform, Share } from "react-native"

import {
  type HeaderMenuAction,
  type HeaderMenuSection,
  HeaderToolbar,
  type HeaderToolbarProps,
  PaneHeader,
  useHeaderActions,
} from "@/components/chrome"
import { haptics, usePaneContext } from "@/design"
import {
  displayEventTitle,
  type EventDate,
  type EventDetails,
  formatEventDateRange,
  personalEventFormRoute,
  resolveLocale,
  toClassShown,
} from "@/features/calendar/data"
import { useHiddenEvents, useHideActions } from "@/features/hidden-events/data"
import { isReadOnly, useDeleteEvent } from "@/features/personal-events"
import { useDisplayZone } from "@/features/settings/prefs"
import { useUses24HourClock } from "@/hooks/use-uses-24-hour-clock"

import type { SessionScopeRequest } from "./event-details-scope"

const dateOf = ({ id, day }: EventDetails): EventDate => ({ uid: id, day })

export type EventDetailsFailure = "hide" | "delete"

// The resolved event's header chrome (decision 3A): a personal event gets an
// Edit button, and both kinds get the `•••` native menu — Share, Customize
// subject (a synced course only), the exam verb, then Hide / Unhide for a synced event or a destructive Delete for a
// personal one. Hide is one verb: a recurring course then asks whether it
// covers this session or all of them; a delete asks for confirmation because
// it cannot be undone.
export function useEventDetailsToolbar(
  event: EventDetails,
  {
    shown,
    onCustomizeSubject,
    examSection,
    sessions,
    chooseScope,
    onClose,
  }: {
    /** What Share sends — the event as displayed (a customized subject's name). */
    shown: EventDetails
    /** Opens the subject editor; absent when the event has no subject. */
    onCustomizeSubject?: (() => void) | undefined
    /** The exam override verb, between Share and Hide / Delete. */
    examSection: HeaderMenuSection
    /** Synced sessions sharing the feed title, this one included. */
    sessions: number
    /** Asks this session / all sessions (applies at once for a lone one). */
    chooseScope: (request: SessionScopeRequest) => void
    /** Closes the event details pane when presented inline. */
    onClose?: (() => void) | undefined
  },
): {
  toolbar: HeaderToolbarProps
  failure: EventDetailsFailure | undefined
} {
  const { t } = useTranslation()
  const router = useRouter()
  const pane = usePaneContext()
  const dismiss =
    pane.presentation === "pane"
      ? () => (onClose ?? pane.onClose)?.()
      : () => router.back()
  const share = useShareEvent(shown)
  const hide = useHideMenu(event, sessions, chooseScope, dismiss)
  const remove = useDeleteMenu(event, dismiss)

  const shareSection: HeaderMenuSection = {
    id: "share",
    actions: [
      {
        id: "share",
        label: t("eventDetails.share.action"),
        icon: { ios: "square.and.arrow.up", android: "share" },
        onPress: share,
      },
    ],
  }

  const subjectSection: HeaderMenuSection | undefined =
    onCustomizeSubject === undefined
      ? undefined
      : {
          id: "subject",
          actions: [
            {
              id: "customize-subject",
              label: t("eventDetails.customizeSubject.action"),
              icon: { ios: "paintpalette", android: "palette" },
              onPress: onCustomizeSubject,
            },
          ],
        }

  const menu = {
    accessibilityLabel: t("eventDetails.more.label"),
    testID: "event-details-more",
    sections: [
      shareSection,
      ...(subjectSection ? [subjectSection] : []),
      ...(examSection.actions.length > 0 ? [examSection] : []),
      ...(event.kind !== "personal"
        ? [hide.section]
        : isReadOnly(event)
          ? []
          : [remove.section]),
    ],
  }

  if (event.kind !== "personal") {
    return {
      toolbar: { menu },
      failure: hide.failed ? "hide" : undefined,
    }
  }

  if (isReadOnly(event)) return { toolbar: { menu }, failure: undefined }

  return {
    toolbar: {
      actions: [
        {
          icon: { ios: "pencil", android: "edit" },
          accessibilityLabel: t("eventDetails.edit.actionLabel"),
          testID: "event-details-edit",
          onPress: () =>
            router.push(
              personalEventFormRoute(dateOf(event), {
                origin: "event-details",
              }),
            ),
        },
      ],
      menu,
    },
    failure: remove.failed ? "delete" : undefined,
  }
}

function useShareEvent(event: EventDetails) {
  const { t, i18n } = useTranslation()
  const zone = useDisplayZone()
  const uses24HourClock = useUses24HourClock()
  return () => {
    const lines = [
      event.canceled ? t("home.agenda.canceled") : undefined,
      displayEventTitle(event.title, t("calendar.event.noTitle")),
      formatEventDateRange(
        event.startsAt,
        event.endsAt,
        resolveLocale(i18n.language),
        event.allDay,
        zone,
        uses24HourClock,
      ),
      event.location,
    ].filter((line): line is string => line !== undefined && line.length > 0)
    // The share sheet itself offers Copy, so there is no separate copy item.
    void Share.share({ message: lines.join("\n") }).catch(() => undefined)
  }
}

function useHideMenu(
  event: EventDetails,
  sessions: number,
  chooseScope: (request: SessionScopeRequest) => void,
  onDismiss: () => void,
): {
  section: HeaderMenuSection
  failed: boolean
} {
  const { t } = useTranslation()
  const { uidHiddenEvents, namedHiddenEvents } = useHiddenEvents()
  const { hideByUid, hideByName, showAgain, failed } = useHideActions()

  const title = event.title
  const hiddenByUid = uidHiddenEvents.includes(event.id)
  const hiddenByName = title !== undefined && namedHiddenEvents.includes(title)

  const leaveOn = (hidden: boolean) => {
    if (!hidden) {
      haptics.error()
      return
    }
    haptics.success()
    onDismiss()
  }

  if (hiddenByUid || hiddenByName) {
    return {
      section: {
        id: "visibility",
        actions: [
          {
            id: "unhide",
            label: t("eventDetails.unhide.action"),
            icon: { ios: "eye", android: "visibility" },
            onPress: () => {
              const shown = showAgain({
                classes: hiddenByUid ? [event.id] : [],
                subjects: hiddenByName ? [normalizeSubjectKey(title)] : [],
              })
              if (shown) haptics.success()
              else haptics.error()
            },
          },
        ],
      },
      failed,
    }
  }

  const label = t("eventDetails.hide.action")
  const hideThis = () => leaveOn(hideByUid(toClassShown(event)))
  const hideAll = () => {
    if (title !== undefined) leaveOn(hideByName(title))
  }
  const request: SessionScopeRequest = {
    title: label,
    // Hide-by-name goes by the title: an untitled event has no course.
    sessions: title === undefined ? 1 : sessions,
    destructive: true,
    onThisSession: hideThis,
    onAllSessions: hideAll,
  }
  const actions: HeaderMenuAction[] = [
    {
      id: "hide",
      label,
      icon: { ios: "eye.slash", android: "visibility_off" },
      destructive: true,
      onPress: () => chooseScope(request),
    },
  ]
  return { section: { id: "visibility", actions }, failed }
}

function useDeleteMenu(
  event: EventDetails,
  onDismiss: () => void,
): {
  section: HeaderMenuSection
  failed: boolean
} {
  const { t } = useTranslation()
  const deletion = useDeleteEvent()
  // One prompt at a time: a second tap while the alert is up, or while the
  // delete is in flight, does nothing.
  const busy = useRef(false)

  const confirmDelete = () => {
    if (busy.current) return
    busy.current = true
    haptics.warning()
    const release = () => {
      busy.current = false
    }
    Alert.alert(
      t("personalEvents.form.deleteConfirmation.title"),
      t("personalEvents.form.deleteConfirmation.message"),
      [
        {
          text: t("personalEvents.form.deleteConfirmation.cancel"),
          style: "cancel",
          onPress: release,
        },
        {
          text: t("personalEvents.form.deleteConfirmation.confirm"),
          style: "destructive",
          onPress: async () => {
            const removed = await deletion.remove(dateOf(event))
            release()
            if (!removed) {
              haptics.error()
              return
            }
            haptics.success()
            onDismiss()
          },
        },
      ],
      Platform.OS === "android"
        ? { cancelable: true, onDismiss: release }
        : undefined,
    )
  }

  return {
    section: {
      id: "delete",
      actions: [
        {
          id: "delete",
          label: t("eventDetails.delete.action"),
          icon: { ios: "trash", android: "delete" },
          destructive: true,
          onPress: confirmDelete,
        },
      ],
    },
    failed: deletion.failed,
  }
}

export function EventDetailsHeader({
  toolbar,
  onClose,
}: {
  toolbar?: HeaderToolbarProps
  onClose?: (() => void) | undefined
}) {
  const { t } = useTranslation()
  const pane = usePaneContext()
  // Merged options outlive the toolbar: an event gone mid-view (a sync
  // removed it) must not keep its Edit / Hide actions, so the right side is
  // cleared explicitly once there is no toolbar.
  const clearedRight = useHeaderActions({ right: [] })

  if (pane.presentation === "pane") {
    return (
      <PaneHeader
        title={t("eventDetails.title")}
        actions={toolbar?.actions}
        menu={toolbar?.menu}
        onClose={onClose ?? pane.onClose}
        closeAccessibilityLabel={t("workspace.companion.close")}
        testID="event-details-pane-header"
      />
    )
  }

  return (
    <>
      <Stack.Screen
        options={{
          // On Android the title of the event is the title of the page.
          title: Platform.OS === "android" ? "" : t("eventDetails.title"),
          ...(toolbar ? {} : clearedRight),
        }}
      />
      {toolbar ? <HeaderToolbar {...toolbar} /> : null}
    </>
  )
}
