import { type SyntheticEvent, useEffect, useRef } from "react"

/**
 * Stops a second tap while the next page loads: Keycloak refuses the second
 * request. A page brought back from the memory of the browser works again.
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
    if (done.current) event.preventDefault()
    done.current = true
  }
}
