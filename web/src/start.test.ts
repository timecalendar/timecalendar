import { beforeEach, describe, expect, it, vi } from "vitest"
import { SESSION_COOKIE } from "./lib/session/cookies.server"
import { startInstance } from "./start"

const SITE = "https://site.example.test"

/** Runs a request through what `start.ts` puts before each server function. */
const send = async (headers: Record<string, string>) => {
  const { requestMiddleware = [] } = await startInstance.getOptions()
  // The proxy ends https, and gives the request to an http server.
  const request = new Request("http://site.example.test/_serverFn/delete", {
    method: "POST",
    headers,
  })
  type Answer = { response: Response }
  const run = async (position: number): Promise<Answer> => {
    const middleware = requestMiddleware[position]
    if (!middleware) return { response: new Response("passed") }
    const check = middleware.options.server as unknown as (context: {
      request: Request
      handlerType: "serverFn"
      next: () => Promise<Answer>
    }) => Promise<Answer | Response>
    const next = () => run(position + 1)
    const answer = await check({ request, handlerType: "serverFn", next })
    return answer instanceof Response ? { response: answer } : answer
  }
  const { response } = await run(0)
  return response.ok ? response.text() : response.status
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

  it("accept a visitor with an old session where nobody can sign in", async () => {
    expect(
      await send({
        "sec-fetch-site": "same-origin",
        cookie: `${SESSION_COOKIE}=old`,
      }),
    ).toBe("passed")
  })
})
