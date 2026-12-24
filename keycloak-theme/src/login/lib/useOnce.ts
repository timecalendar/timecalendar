import { type SyntheticEvent, useEffect, useRef } from "react"

const KEYS_OF_ANOTHER_TAB = ["ctrlKey", "metaKey", "shiftKey"] as const
const opensElsewhere = ({ nativeEvent }: SyntheticEvent) =>
  nativeEvent instanceof MouseEvent &&
  KEYS_OF_ANOTHER_TAB.some((key) => nativeEvent[key])

/**
 * Stops a second tap while the next page loads: Keycloak refuses the second
 * request. A page brought back from the memory of the browser works again, and a
 * link opened in another tab or window leaves this page as it is.
 */
export const useOnce = () => {
  const done = useRef(false)
  useEffect(() => {
    const reset = () => {
      done.current = false
    }
    window.addEventListener("pageshow", reset)
    return () => window.removeEventListener("pageshow", reset)
  }, [])
  return (event: SyntheticEvent) => {
    if (opensElsewhere(event)) return
    if (done.current) event.preventDefault()
    done.current = true
  }
}
