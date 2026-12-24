import type { SignInIdentity, SyncClient } from "@timecalendar/client-core/sync"
import { router, Stack } from "expo-router"
import { useEffect, useRef, useState } from "react"
import { useTranslation } from "react-i18next"

import { SheetHeader } from "@/components/chrome"
import { RootPage, StatusView } from "@/design"
import {
  getJoining,
  type JoiningState,
  useJoiningState,
} from "@/features/account/data/joining"
import { DEVICE_KIND } from "@/features/account/ui/shared/device"
import { useSyncCalendars } from "@/features/calendar/data"
import { getJoinedClasses } from "@/features/sync/data/arrivals"

import { JoiningEnd } from "./end"
import { JoiningFailed } from "./failure"
import { JoiningQuestion } from "./question"

type DoneState = Extract<JoiningState, { step: "done" }>

const isBeforeAnswer = ({ step }: JoiningState) =>
  step === "idle" || step === "reading" || step === "ask"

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
    joining.leave()
    close()
  }
  const finish = () => close(endsFirstLaunch ? "home" : "back")

  useEffect(() => {
    joining.begin(identity)
  }, [joining, identity])
  useEffect(() => () => joining.leave(), [joining])

  const hasNothingToShow =
    (state.step === "idle" && identity === null) ||
    (state.step === "done" && state.isSilent)
  const closeRef = useRef(close)
  useEffect(() => {
    closeRef.current = close
  })
  useEffect(() => {
    if (hasNothingToShow) closeRef.current()
  }, [hasNothingToShow])

  return (
    <>
      <Stack.Screen options={{ title: t("account.joining.header") }} />
      <SheetHeader
        cancel={
          isBeforeAnswer(state)
            ? { label: t("common.cancel"), onPress: cancel }
            : {
                label: t("account.joining.close"),
                onPress: state.step === "done" ? finish : () => close(),
              }
        }
        testID="joining"
      />
      {state.step === "ask" ? (
        <JoiningQuestion
          sheet={state.sheet}
          identity={state.identity}
          device={DEVICE_KIND}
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
