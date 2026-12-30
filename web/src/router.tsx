// First: it must run before any schema is created.
import "@/lib/zod-setup"
import { QueryCache, QueryClient } from "@tanstack/react-query"
import { createRouter } from "@tanstack/react-router"
import { createNonce } from "@/lib/content-policy"
import { getApiErrorMessage } from "@/lib/error-message"
import { loadNamespaces } from "@/lib/i18n"
import { ensureToasterMounted } from "@/lib/toastMount"
import type { Language, Namespace } from "@/locales"
import { DefaultError } from "@/components/DefaultError"
import { DefaultNotFound } from "@/components/DefaultNotFound"
import { routeTree } from "./routeTree.gen"

type LocaleRequirement = readonly [Language, readonly Namespace[]]

declare module "@tanstack/react-router" {
  interface StaticDataRouteOption {
    i18n?: readonly LocaleRequirement[]
  }
}

/**
 * When the page wakes up, the router puts it at the saved place, or at the top.
 * By then a reader on a slow connection has often scrolled, and must stay
 * there. A reload is already at its place too: an inline script put it there.
 */
const keepsFirstScroll = () => {
  let isAwake = typeof window === "undefined"
  return () => {
    const isMoved = !isAwake && window.scrollY > 0
    isAwake = true
    return !isMoved
  }
}

// A new router, and with it a new QueryClient, for every request: nothing
// cached for one visitor can leak into another's server render.
export function getRouter() {
  const queryClient = new QueryClient({
    queryCache: new QueryCache({
      onError: (error, query) => {
        if (query.meta?.silentError === true) return
        ensureToasterMounted()
        void import("sonner").then(({ toast }) => {
          toast.error(getApiErrorMessage(error))
        })
      },
    }),
  })

  const router = createRouter({
    routeTree,
    context: { queryClient },
    // Marks the inline scripts of this answer; the root route puts the same
    // nonce in its Content-Security-Policy.
    ssr: { nonce: createNonce() },
    scrollRestoration: keepsFirstScroll(),
    defaultPreload: "intent",
    defaultNotFoundComponent: DefaultNotFound,
    defaultErrorComponent: DefaultError,
    // Record the matched routes' namespaces on SSR so client hydration loads
    // them before React hydrates (zero flash, zero hydration mismatch).
    dehydrate: () => {
      const i18n: LocaleRequirement[] = []
      for (const match of router.state.matches) {
        const reqs = router.routesById[match.routeId]?.options.staticData?.i18n
        if (reqs) i18n.push(...reqs)
      }
      return { i18n }
    },
    hydrate: async (dehydrated: { i18n?: readonly LocaleRequirement[] }) => {
      if (dehydrated?.i18n?.length) {
        await Promise.all(
          dehydrated.i18n.map(([lng, namespaces]) =>
            loadNamespaces(lng, namespaces),
          ),
        )
      }
    },
  })

  return router
}
