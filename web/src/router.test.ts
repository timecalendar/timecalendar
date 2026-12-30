import { QueryClient } from "@tanstack/react-query"
import { afterEach, describe, expect, it, vi } from "vitest"
import * as i18nModule from "@/lib/i18n"
import { Route as AppRoute } from "./app/app"
import { getRouter } from "./router"

afterEach(() => {
  vi.restoreAllMocks()
})

describe("router locale dehydration and hydration", () => {
  it("omits client-only (ssr: false) route locale chunks from dehydrate", () => {
    const router = getRouter()
    const dehydrate = router.options.dehydrate as () => {
      i18n: readonly (readonly [string, readonly string[]])[]
    }

    // Simulate /app being in router.state.matches during SSR.
    vi.spyOn(router, "state", "get").mockReturnValue({
      ...router.state,
      matches: [{ routeId: "__root__" }, { routeId: "/app" }],
    } as typeof router.state)

    expect(dehydrate()).toEqual({ i18n: [] })
  })

  it("does not crash router hydration when a locale chunk fails to download offline", async () => {
    vi.spyOn(i18nModule, "loadNamespaces").mockRejectedValueOnce(
      new TypeError("Failed to fetch locale chunk"),
    )

    const router = getRouter()
    const hydrate = router.options.hydrate as (dehydrated: {
      i18n?: readonly (readonly [string, readonly string[]])[]
    }) => Promise<void>

    await expect(hydrate({ i18n: [["fr", ["home"]]] })).resolves.toBeUndefined()
  })

  it("does not reject /app beforeLoad when locale chunk loading fails offline", async () => {
    vi.spyOn(i18nModule, "loadNamespaces").mockRejectedValueOnce(
      new TypeError("Failed to fetch calendar locale chunk"),
    )

    const beforeLoad = AppRoute.options.beforeLoad as (args: {
      context: { queryClient: QueryClient }
    }) => Promise<void>

    await expect(
      beforeLoad({ context: { queryClient: new QueryClient() } }),
    ).resolves.toBeUndefined()
  })
})
