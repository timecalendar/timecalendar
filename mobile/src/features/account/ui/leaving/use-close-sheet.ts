import { router, useNavigation } from "expo-router"
import { useEffect, useEffectEvent, useRef } from "react"

/** Closes the sheet once. A deep link may have opened it with nothing behind. */
export function useCloseSheet(): () => void {
  const isClosed = useRef(false)
  return () => {
    if (isClosed.current) return
    isClosed.current = true
    if (router.canDismiss()) router.dismiss()
    else router.replace("/")
  }
}

/**
 * Closes the sheet by itself once it is over. `router` closes the screen that is above
 * everything: with one above the sheet, such as the question after a sign-in, it waits.
 */
export function useCloseWhenOver(isOver: boolean, close: () => void): void {
  const navigation = useNavigation()
  const end = useEffectEvent(close)
  useEffect(() => {
    if (!isOver) return
    if (navigation.isFocused()) return end()
    return navigation.addListener("focus", () => end())
  }, [navigation, isOver])
}
