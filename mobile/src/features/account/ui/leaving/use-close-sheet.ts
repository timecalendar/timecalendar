import { router } from "expo-router"
import { useRef } from "react"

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
