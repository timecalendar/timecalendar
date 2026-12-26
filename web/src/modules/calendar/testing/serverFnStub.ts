// A stand-in for `@tanstack/react-start` in Vitest: outside the Start runtime a
// server function cannot run, so the stub calls its validator and handler in
// process. The handler's API calls still go over HTTP, where MSW answers them.
//
//   vi.mock("@tanstack/react-start", () => import("@/modules/calendar/testing/serverFnStub"))

type Validator = (input: unknown) => unknown
type Handler = (context: { data: unknown }) => unknown

export const createServerFn = () => {
  let validate: Validator = (input) => input
  const builder = {
    validator: (validator: Validator | { parse: Validator }) => {
      validate =
        typeof validator === "function"
          ? validator
          : (input) => validator.parse(input)
      return builder
    },
    // Async like the real RPC: a rejected input rejects the returned promise.
    handler: (handler: Handler) => (options?: { data?: unknown }) =>
      Promise.resolve().then(() => handler({ data: validate(options?.data) })),
  }
  return builder
}

export const createServerOnlyFn = <Work>(work: Work) => work

/** The API base URL the stubbed server functions call; register MSW handlers on it. */
export const TEST_API_URL = "http://api.test"

/** Points the API client at `TEST_API_URL`. */
export const pointApiAtTestServer = () => {
  window.__TIMECALENDAR_ENV__ = { NEXT_PUBLIC_BACKEND_URL: TEST_API_URL }
}
