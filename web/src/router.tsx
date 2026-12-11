import { QueryCache, QueryClient } from "@tanstack/react-query"
import { createRouter } from "@tanstack/react-router"
import { toast } from "sonner"
import { getApiErrorMessage } from "@/modules/shared/helpers/error-message"
import { DefaultError } from "@/modules/shared/components/DefaultError"
import { DefaultNotFound } from "@/modules/shared/components/DefaultNotFound"
import { routeTree } from "./routeTree.gen"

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
    scrollRestoration: true,
    defaultPreload: "intent",
    defaultNotFoundComponent: DefaultNotFound,
    defaultErrorComponent: DefaultError,
  })
}
