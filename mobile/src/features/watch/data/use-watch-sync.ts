import { useEffect, useState } from "react"
import { useTranslation } from "react-i18next"
import { AppState, Platform } from "react-native"

import {
  calendarEvents,
  checklistItems,
  classMarks,
  dateMarks,
  personalEvents,
  subjectOverrides,
  subscribeToTableChanges,
  userCalendars,
} from "@/db"
import { useDisplayZone } from "@/features/settings/prefs"

import { addWatchStateListener, getWatchState } from "./native-bridge"
import { followWatch, updateWatch } from "./send"

/** Everything that `readWatchTimetable` reads. */
const TABLES = [
  calendarEvents,
  userCalendars,
  personalEvents,
  dateMarks,
  checklistItems,
  classMarks,
  subjectOverrides,
]

/** A refresh writes several tables one after the other. One document is enough. */
export const WATCH_DELAY_MS = 1000

/** Sends in a moment, then after each change and at each opening. Returns how to stop. */
function sendEachChange(): () => void {
  if (Platform.OS !== "ios") return () => undefined
  let timer: ReturnType<typeof setTimeout> | undefined
  const send = () => {
    clearTimeout(timer)
    timer = undefined
    void updateWatch()
  }
  const sendSoon = () => {
    clearTimeout(timer)
    timer = setTimeout(send, WATCH_DELAY_MS)
  }
  const unsubscribe = subscribeToTableChanges(TABLES, sendSoon)
  const appState = AppState.addEventListener("change", (state) => {
    if (state === "active") sendSoon()
    // iOS can stop the app before the end of the delay.
    else if (timer !== undefined) send()
  })
  sendSoon()
  return () => {
    clearTimeout(timer)
    unsubscribe()
    appState.remove()
  }
}

/**
 * Sends the timetable to the watch after each change made on a screen, and at each opening.
 * It reads nothing by itself: without a watch, a change costs one question to iOS.
 */
export function useWatchSync(): void {
  const { i18n } = useTranslation()
  const { language } = i18n
  const timeZone = useDisplayZone()

  useEffect(() => followWatch(), [])
  // The two are in the document.
  useEffect(() => sendEachChange(), [language, timeZone])
}

/** Whether the student has our app on their watch, for the texts that speak of it. */
export function useHasWatchApp(): boolean {
  const [hasApp, setHasApp] = useState(false)
  useEffect(() => {
    if (Platform.OS !== "ios") return
    let isGone = false
    const read = (state: { isSettled: boolean; isAppInstalled: boolean }) => {
      if (!isGone && state.isSettled) setHasApp(state.isAppInstalled)
    }
    const subscription = addWatchStateListener(read)
    void getWatchState().then(read)
    return () => {
      isGone = true
      subscription.remove()
    }
  }, [])
  return hasApp
}
