import type { SignInIdentity } from "@timecalendar/client-core/sync"
import { router } from "expo-router"
import { useEffect, useRef } from "react"

import {
  isBeforeAnswer,
  type Joining,
  useJoiningState,
} from "@/features/account/data/joining"

/**
 * A long write blocks the app: a touch or a swipe made meanwhile arrives just after the
 * end. It was meant for the page before, so the end stays, or comes back.
 */
const LATE_TOUCH_MS = 300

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
