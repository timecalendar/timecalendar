import type { SignInIdentity } from "@timecalendar/client-core/sync"
import { router } from "expo-router"
import { useEffect, useRef } from "react"

import {
  isBeforeAnswer,
  type Joining,
  useJoiningState,
} from "@/features/account/data/joining"

/**
 * A long write or a long draw blocks the app: a touch or a swipe made meanwhile arrives
 * just after the end. It was meant for the page before, so the end stays, or comes back.
 */
const LATE_TOUCH_STEPS = 10
const LATE_TOUCH_STEP_MS = 50

/**
 * Half a second during which the app could answer a touch. One timer would also run out
 * while the app is blocked, and an interval would then ring for each step it missed.
 */
function afterFreeTime(run: () => void): () => void {
  let timer: ReturnType<typeof setTimeout>
  const wait = (steps: number) => {
    timer = setTimeout(
      () => (steps > 1 ? wait(steps - 1) : run()),
      LATE_TOUCH_STEP_MS,
    )
  }
  wait(LATE_TOUCH_STEPS)
  return () => clearTimeout(timer)
}

/**
 * The state of the sheet, and the ways to close it. Closing it by any way before the
 * answer is [Cancel].
 */
export function useJoiningSheet({
  joining,
  identity,
  endsFirstLaunch,
}: {
  joining: Joining
  identity: SignInIdentity | null
  endsFirstLaunch: boolean
}) {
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
  // Nobody to begin for, or the student of this sheet has left. The effect above has
  // already begun for somebody else who signed in.
  const isIdle = state.step === "idle"
  const hasBegun = useRef(false)
  useEffect(() => {
    if (!isIdle) hasBegun.current = true
    else if (
      joining.getState().step === "idle" &&
      (identity === null || hasBegun.current)
    )
      closeRef.current()
  }, [isIdle, identity, joining])

  const isEnd = state.step === "done"
  const isSilentEnd = isEnd && state.isSilent
  const isEndSeen = useRef(false)
  useEffect(() => {
    isEndSeen.current = false
    if (!isEnd) return
    return afterFreeTime(() => {
      isEndSeen.current = true
      if (isSilentEnd) closeRef.current()
    })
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

  return {
    state,
    /** The header has [Cancel], and [Close] afterwards. */
    isCancellable: isBeforeAnswer(state) || isSilentEnd,
    cancel,
    close: () => close(),
    finish,
    closeFromHeader: () => {
      if (!isEnd) close()
      else if (isEndSeen.current) finish()
    },
  }
}
