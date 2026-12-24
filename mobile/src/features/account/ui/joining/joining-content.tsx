import type { SignInIdentity, SyncClient } from "@timecalendar/client-core/sync"
import { router, Stack } from "expo-router"
import { useEffect, useRef, useState } from "react"
import { useTranslation } from "react-i18next"

import { SheetHeader } from "@/components/chrome"
import { RootPage, StatusView } from "@/design"
import {
  getJoining,
  isBeforeAnswer,
  isNotAvailableYet,
  type JoiningState,
  useJoiningState,
} from "@/features/account/data/joining"
import { hasJoined } from "@/features/account/data/session/identity"
import { DEVICE_KIND } from "@/features/account/ui/shared/device"
import { useSyncCalendars } from "@/features/calendar/data"
import { getJoinedClasses } from "@/features/sync/data/arrivals"

import { JoiningEnd } from "./end"
import { JoiningFailed } from "./failure"
import { JoiningNotYet } from "./not-yet"
import { JoiningQuestion } from "./question"

/**
 * A long write blocks the app: a touch or a swipe made meanwhile arrives just after the
 * end. It was meant for the page before, so the end stays, or comes back.
 */
const LATE_TOUCH_MS = 300

type DoneState = Extract<JoiningState, { step: "done" }>

/**
 * The sheet that opens after a sign-in: it begins the joining, asks, and tells
 * the end. Closing it by any way before the answer is [Cancel].
 */
export function JoiningContent({
  client,
  identity,
  endsFirstLaunch = false,
}: {
  client: SyncClient
  identity: SignInIdentity | null
  /** Opened from the school picker: the end leaves for Home. */
  endsFirstLaunch?: boolean
}) {
  const { t } = useTranslation()
  const joining = getJoining(client)
  const state = useJoiningState(joining)
  const isClosed = useRef(false)

  const close = (to: "back" | "home" = "back") => {
    if (isClosed.current) return
    isClosed.current = true
    if (!router.canDismiss()) router.replace("/")
    else if (to === "home") router.dismissTo("/")
    else router.dismiss()
  }
  const cancel = () => {
    if (joining.cancel()) close()
  }
  const finish = () => close(endsFirstLaunch ? "home" : "back")

  useEffect(() => {
    joining.begin(identity)
  }, [joining, identity])
  const closeRef = useRef(close)
  useEffect(() => {
    closeRef.current = close
  })
  const isEmptyPage = state.step === "idle" && identity === null
  useEffect(() => {
    if (isEmptyPage) closeRef.current()
  }, [isEmptyPage])

  const isEnd = state.step === "done"
  const isSilentEnd = isEnd && state.isSilent
  const isEndSeen = useRef(false)
  useEffect(() => {
    isEndSeen.current = false
    if (!isEnd) return
    const timer = setTimeout(() => {
      isEndSeen.current = true
      if (isSilentEnd) closeRef.current()
    }, LATE_TOUCH_MS)
    return () => clearTimeout(timer)
  }, [isEnd, isSilentEnd])
  useEffect(
    () => () => {
      const isUnseenEnd =
        !isClosed.current &&
        !isEndSeen.current &&
        joining.getState().step === "done"
      if (isUnseenEnd && !joining.cancel()) router.push("/account/joining")
      else joining.leave()
    },
    [joining],
  )

  return (
    <>
      <Stack.Screen options={{ title: t("account.joining.header") }} />
      <SheetHeader
        cancel={
          isBeforeAnswer(state) || isSilentEnd
            ? { label: t("common.cancel"), onPress: cancel }
            : {
                label: t("account.joining.close"),
                onPress: () => {
                  if (!isEnd) close()
                  else if (isEndSeen.current) finish()
                },
              }
        }
        testID="joining"
      />
      {state.step === "ask" && isNotAvailableYet(state.sheet) ? (
        <JoiningNotYet device={DEVICE_KIND} onClose={cancel} />
      ) : state.step === "ask" ? (
        <JoiningQuestion
          sheet={state.sheet}
          identity={state.identity}
          device={DEVICE_KIND}
          isSignedIn={hasJoined(state.identity)}
          onAnswer={joining.answer}
          onCancel={cancel}
        />
      ) : state.step === "failed" ? (
        <JoiningFailed
          reason={state.reason}
          device={DEVICE_KIND}
          onRetry={joining.retry}
          onClose={() => close()}
        />
      ) : state.step === "done" && !state.isSilent ? (
        <LoadedEnd
          state={state}
          onDone={finish}
          onSetUpNotifications={() => {
            finish()
            router.push("/notification-settings")
          }}
        />
      ) : (
        <JoiningWait />
      )}
    </>
  )
}

export function JoiningWait() {
  const { t } = useTranslation()
  return (
    <RootPage surface="grouped" lane="readable">
      <StatusView
        kind="loading"
        presentation="screen"
        title={t("account.joining.onItsWay")}
        testID="joining-wait"
      />
    </RootPage>
  )
}

/** The account gives the calendars, the school their classes. */
function LoadedEnd({
  state,
  onDone,
  onSetUpNotifications,
}: {
  state: DoneState
  onDone: () => void
  onSetUpNotifications: () => void
}) {
  const { sync } = useSyncCalendars()
  const [classes, setClasses] = useState<"loading" | "ready" | "missing">(
    "loading",
  )
  const isStarted = useRef(false)
  useEffect(() => {
    if (isStarted.current) return
    isStarted.current = true
    // Already asked by the joining itself, which goes on when this page closes.
    const asked = getJoinedClasses() ?? sync({ freshAfterCurrent: true })
    void asked.then((outcome) =>
      setClasses(outcome?.status === "failed" ? "missing" : "ready"),
    )
  }, [sync])
  return (
    <JoiningEnd
      result={state.result}
      classes={classes}
      onCompare={() => router.push("/account/differences")}
      onSetUpNotifications={onSetUpNotifications}
      onDone={onDone}
    />
  )
}
