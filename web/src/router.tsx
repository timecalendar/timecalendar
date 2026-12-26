// First: it must run before any schema is created.
import "@/lib/zod-setup"
import { QueryCache, QueryClient } from "@tanstack/react-query"
import { createRouter } from "@tanstack/react-router"
import { toast } from "sonner"
import { createNonce } from "@/lib/content-policy"
import { getApiErrorMessage } from "@/lib/error-message"
import { DefaultError } from "@/components/DefaultError"
import { DefaultNotFound } from "@/components/DefaultNotFound"
import { routeTree } from "./routeTree.gen"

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
        toast.error(getApiErrorMessage(error))
      },
    }),
  })

  return createRouter({
    routeTree,
    context: { queryClient },
    // Marks the inline scripts of this answer; the root route puts the same
    // nonce in its Content-Security-Policy.
    ssr: { nonce: createNonce() },
    scrollRestoration: keepsFirstScroll(),
    defaultPreload: "intent",
    defaultNotFoundComponent: DefaultNotFound,
    defaultErrorComponent: DefaultError,
  })
}
