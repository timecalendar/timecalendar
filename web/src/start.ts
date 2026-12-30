import {
  createCsrfMiddleware,
  createMiddleware,
  createStart,
} from "@tanstack/react-start"
import { compressHttpResponse } from "@/lib/compressResponse.server"
import { readServerPublicEnv } from "@/lib/env"
import { answerWithoutLeftSession } from "@/lib/session/leftSession.server"
import { getSessionServices } from "@/lib/session/services.server"
import { createSsrHtmlCache } from "@/lib/ssrHtmlCache.server"

/**
 * For the browsers that do not send `Sec-Fetch-Site`. Our own address is a
 * setting: behind the proxy, the request says `http`.
 */
const isOurOrigin = (
  origin: string,
  { request }: { request: Request },
): boolean => {
  const site = readServerPublicEnv().VITE_FRONTEND_URL
  return origin === new URL(URL.canParse(site) ? site : request.url).origin
}

// TanStack Start protects the server functions against other sites by itself
// only while this file does not exist: without this middleware, a page of
// another site could delete the account of a signed-in student.
const refuseOtherSites = createCsrfMiddleware({
  filter: ({ handlerType }) => handlerType === "serverFn",
  origin: isOurOrigin,
})

const compressResponse = createMiddleware().server(
  async ({ request, next }) => {
    const result = await next()
    if (import.meta.env.DEV) return result
    return {
      ...result,
      response: compressHttpResponse(request, result.response),
    }
  },
)

const endLeftSession = createMiddleware().server(({ request, next }) =>
  answerWithoutLeftSession(
    request,
    getSessionServices,
    async () => (await next()).response,
  ),
)

const publicSsrCache = createSsrHtmlCache({
  isEnabled: () =>
    !import.meta.env.DEV &&
    import.meta.env.MODE !== "test" &&
    !process.env.VITEST,
})

const cachePublicSsr = createMiddleware().server(({ request, next }) =>
  publicSsrCache.handle(request, async () => (await next()).response),
)

export const startInstance = createStart(() => ({
  requestMiddleware: [
    refuseOtherSites,
    compressResponse,
    endLeftSession,
    cachePublicSsr,
  ],
}))
