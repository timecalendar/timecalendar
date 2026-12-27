import { preventAutoHideAsync } from "expo-splash-screen"
import { type PropsWithChildren, use } from "react"
import { AppRegistry, AppState, Platform } from "react-native"

import {
  isInBackground,
  recordBackgroundStep,
  startedByMessage,
} from "@/features/background-refresh/data/native-bridge"

const ASK_EVERY_MS = 1000
/** Counted in questions, not in time: iOS stops the clock of an app that it suspends. */
const MAX_UNANSWERED = 5

const Screens = ({ children }: PropsWithChildren) => children

/** Resolves when the student opens the app, or when nothing says that they did not. */
function whenOpened(): Promise<void> {
  recordBackgroundStep("screens held")
  void preventAutoHideAsync().catch(() => undefined)
  return new Promise((resolve) => {
    let isOpen = false
    let unanswered = 0
    const open = () => {
      if (isOpen) return
      isOpen = true
      subscription.remove()
      clearInterval(timer)
      recordBackgroundStep("screens open")
      resolve()
    }
    // A missed event must not hold the screens, and iOS sends none for the moment
    // before the app is active.
    const ask = () => {
      if (AppState.currentState === "active" || unanswered === MAX_UNANSWERED) {
        open()
        return
      }
      unanswered += 1
      isInBackground().then((isAway) => {
        unanswered = 0
        if (!isAway) open()
      }, open)
    }
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") open()
    })
    const timer = setInterval(ask, ASK_EVERY_MS)
    ask()
  })
}

function mustHold(): boolean {
  try {
    return startedByMessage()
  } catch {
    recordBackgroundStep("no answer about the start")
    return false
  }
}

const rootThatWaits = (opened: Promise<void>) =>
  function HeldScreens({ children }: PropsWithChildren) {
    use(opened)
    return children
  }

/**
 * On iPhone, a message can start the app without the student. Nothing of the router
 * mounts then until they open the app: no refresh, no sign-in, no reminder. In doubt,
 * the screens open. Call it before the router registers the root.
 *
 * The root waits with `use`, so React Native shows no content at all. An empty root would
 * tell expo-updates that the update works before any screen of it ran, and expo-updates
 * would no longer go back from one that crashes.
 */
export function holdScreensAfterMessage(): void {
  if (Platform.OS !== "ios") return
  let Root: typeof Screens | undefined
  // React Native asks just before it mounts a root. Only the first answer counts.
  AppRegistry.setWrapperComponentProvider(
    () => (Root ??= mustHold() ? rootThatWaits(whenOpened()) : Screens),
  )
}
