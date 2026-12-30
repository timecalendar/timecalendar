import {
  type ComponentType,
  useEffect,
  useState,
  useSyncExternalStore,
} from "react"
import { ErrorBoundary } from "react-error-boundary"
import {
  getToasterRequestCount,
  markToasterLoaded,
  subscribeToasterMount,
} from "@/lib/toastMount"

type ToasterModule = { Toaster: ComponentType }

const defaultLoadToaster = (): Promise<ToasterModule> =>
  import("@timecalendar/design/toaster")

let cachedToaster: ComponentType | null = null
let pendingToaster: Promise<ComponentType | null> | null = null

const loadDefaultToaster = (): Promise<ComponentType | null> => {
  if (cachedToaster) return Promise.resolve(cachedToaster)
  pendingToaster ??= defaultLoadToaster()
    .then((m) => {
      cachedToaster = m.Toaster
      markToasterLoaded()
      return cachedToaster
    })
    .catch(() => null)
    .finally(() => {
      pendingToaster = null
    })
  return pendingToaster
}

const serverRequestCount = () => 0

type DeferredToasterProps = {
  /** Overrides the dynamic module loader (tests). */
  load?: () => Promise<ToasterModule>
}

/**
 * Mounts Sonner's `<Toaster />` lazily only once requested (on `/app` or first
 * error toast) so `sonner` and its dialog MutationObservers stay out of the
 * root entry bundle and marketing pages.
 *
 * Isolates failed chunk downloads and render errors so an offline `/app` never
 * crashes, and retries automatically on later toast requests or reconnect.
 */
export function DeferredToaster({ load }: DeferredToasterProps = {}) {
  const requestCount = useSyncExternalStore(
    subscribeToasterMount,
    getToasterRequestCount,
    serverRequestCount,
  )
  const [Toaster, setToaster] = useState<ComponentType | null>(() =>
    load ? null : cachedToaster,
  )

  useEffect(() => {
    if (requestCount === 0 || Toaster) return
    let active = true
    const attemptLoad = () => {
      const task = load
        ? load()
            .then((m) => m.Toaster)
            .catch(() => null)
        : loadDefaultToaster()
      void task.then((loaded) => {
        if (active && loaded) setToaster(() => loaded)
      })
    }
    attemptLoad()
    window.addEventListener("online", attemptLoad)
    return () => {
      active = false
      window.removeEventListener("online", attemptLoad)
    }
  }, [requestCount, Toaster, load])

  if (!Toaster) return null
  return (
    <ErrorBoundary fallback={null}>
      <Toaster />
    </ErrorBoundary>
  )
}
