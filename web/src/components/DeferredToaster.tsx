import { lazy, Suspense, useSyncExternalStore } from "react"
import { isToasterRequested, subscribeToasterMount } from "@/lib/toastMount"

const LazyToaster = lazy(() =>
  import("@timecalendar/design/toaster").then((m) => ({
    default: m.Toaster,
  })),
)

const isServer = () => false

/**
 * Mounts Sonner's `<Toaster />` lazily only once requested (on `/app` or first
 * error toast) so `sonner` and its dialog MutationObservers stay out of the
 * root entry bundle and marketing pages.
 */
export function DeferredToaster() {
  const mounted = useSyncExternalStore(
    subscribeToasterMount,
    isToasterRequested,
    isServer,
  )

  if (!mounted) return null
  return (
    <Suspense fallback={null}>
      <LazyToaster />
    </Suspense>
  )
}
