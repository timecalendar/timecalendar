import { normalizeSubjectKey } from "@timecalendar/client-core/subjects"
import { Stack, useRouter } from "expo-router"
import type { ReactNode } from "react"
import { useTranslation } from "react-i18next"
import { Platform, Share } from "react-native"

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
import {
  isReadOnly,
  type LastShown,
  toDateOnScreen,
} from "@/features/personal-events/data"
import { usePersonalEventDeletion } from "@/features/personal-events/edits"
import { useDisplayZone } from "@/features/settings/prefs"
import { useUses24HourClock } from "@/hooks/use-uses-24-hour-clock"

import type { SessionScopeRequest } from "./event-details-scope"

const dateOf = ({ id, day }: EventDetails): EventDate => ({ uid: id, day })

/** "changed": the date to delete is not the one of the screen any more. */
export type EventDetailsFailure = "hide" | "delete" | "changed"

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
    isAway,
    place,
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
    /** The date is missing: a press does nothing. */
    isAway: boolean
    /** Where the date is now, for a question that is open. */
    place: LastShown | null
    /** Closes the event details pane when presented inline. */
    onClose?: (() => void) | undefined
  },
): {
  toolbar: HeaderToolbarProps
  failure: EventDetailsFailure | undefined
  /** Which dates to delete, on Android. */
  question: ReactNode
} {
  const { t } = useTranslation()
  const router = useRouter()
  const pane = usePaneContext()
  const dismiss =
    pane.presentation === "pane"
      ? () => (onClose ?? pane.onClose)?.()
      : () => router.back()
  const share = useShareEvent(shown, isAway)
  const hide = useHideMenu(event, sessions, chooseScope, dismiss)
  const remove = useDeleteMenu(event, { isAway, shown: place }, dismiss)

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
      question: null,
    }
  }

  if (isReadOnly(event))
    return { toolbar: { menu }, failure: undefined, question: null }

  return {
    toolbar: {
      actions: [
        {
          icon: { ios: "pencil", android: "edit" },
          accessibilityLabel: t("eventDetails.edit.actionLabel"),
          testID: "event-details-edit",
          onPress: () => {
            if (isAway) return
            router.push(
              personalEventFormRoute(dateOf(event), {
                origin: "event-details",
              }),
            )
          },
        },
      ],
      menu,
    },
    failure: remove.failure
      ? remove.failure === "changed"
        ? "changed"
        : "delete"
      : undefined,
    question: remove.question,
  }
}

function useShareEvent(event: EventDetails, isAway: boolean) {
  const { t, i18n } = useTranslation()
  const zone = useDisplayZone()
  const uses24HourClock = useUses24HourClock()
  return () => {
    if (isAway) return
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
  options: { isAway: boolean; shown: LastShown | null },
  onDismiss: () => void,
): {
  section: HeaderMenuSection
  failure: ReturnType<typeof usePersonalEventDeletion>["failure"]
  question: ReactNode
} {
  const { t } = useTranslation()
  const { requestDelete, question, failure } = usePersonalEventDeletion(options)

  const confirmDelete = async () => {
    if (options.isAway) return
    const { id: uid, day, series, startsAt, title } = event
    const outcome = await requestDelete(
      toDateOnScreen({ uid, day, series, startsAt }),
      displayEventTitle(title, t("calendar.event.noTitle")),
    )
    if (outcome === "saved") onDismiss()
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
          onPress: () => void confirmDelete(),
        },
      ],
    },
    failure,
    question,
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
