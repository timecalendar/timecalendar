import { useEffect } from "react"

/**
 * The student confirms an address in another app, and this page learns nothing
 * about it. Coming back to it reloads it once: Keycloak then shows what is next.
 */
export const reloadPage = () => {
  const url = new URL(window.location.href)
  // With this code the reload would count as "send the email again".
  url.searchParams.delete("session_code")
  window.location.replace(url)
}

export const useReloadOnReturn = (reload: () => void = reloadPage) => {
  useEffect(() => {
    let left = document.visibilityState === "hidden"
    const reloadWhenOnline = () => {
      if (navigator.onLine) reload()
      else window.addEventListener("online", reload, { once: true })
    }
    const onVisibility = () => {
      if (document.visibilityState === "hidden") left = true
      else if (left) reloadWhenOnline()
    }
    // A page brought back from the memory of the browser is as old.
    const onShow = (event: PageTransitionEvent) => {
      if (event.persisted) reloadWhenOnline()
    }
    document.addEventListener("visibilitychange", onVisibility)
    window.addEventListener("pageshow", onShow)
    return () => {
      document.removeEventListener("visibilitychange", onVisibility)
      window.removeEventListener("pageshow", onShow)
      window.removeEventListener("online", reload)
    }
  }, [reload])
}
