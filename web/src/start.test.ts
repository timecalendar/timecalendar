import { beforeEach, describe, expect, it, vi } from "vitest"
import { startInstance } from "./start"

const SITE = "https://site.example.test"

/** Runs a request through what `start.ts` puts before each server function. */
const send = async (headers: Record<string, string>) => {
  const { requestMiddleware = [] } = await startInstance.getOptions()
  const next = vi.fn(() => Promise.resolve("passed"))
  let answer: unknown
  for (const middleware of requestMiddleware) {
    const check = middleware.options.server as unknown as (context: {
      request: Request
      handlerType: "serverFn"
      next: typeof next
    }) => Promise<unknown>
    answer = await check({
      // The proxy ends https, and gives the request to an http server.
      request: new Request("http://site.example.test/_serverFn/delete", {
        method: "POST",
        headers,
      }),
      handlerType: "serverFn",
      next,
    })
  }
  return answer instanceof Response ? answer.status : "passed"
}

beforeEach(() => {
  vi.stubEnv("VITE_FRONTEND_URL", `${SITE}/`)
  return () => vi.unstubAllEnvs()
})

// Creating `src/start.ts` removes the protection that TanStack Start adds by
// itself: these tests fail when the middleware is missing.
describe("server functions", () => {
  it.each<Record<string, string>>([
    { "sec-fetch-site": "cross-site" },
    { "sec-fetch-site": "same-site" },
    { "sec-fetch-site": "none" },
    { origin: "https://example.test" },
    { origin: "null" },
    { referer: "https://example.test/page" },
    {},
  ])("refuse a request that is not ours: %o", async (headers) => {
    expect(await send(headers)).toBe(403)
  })

  it.each<Record<string, string>>([
    { "sec-fetch-site": "same-origin" },
    { origin: SITE },
    { referer: `${SITE}/account-deletion` },
  ])("accept a request of our page: %o", async (headers) => {
    expect(await send(headers)).toBe("passed")
  })
})
