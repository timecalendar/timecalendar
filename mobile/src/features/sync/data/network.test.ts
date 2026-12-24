import type { SyncAnswer, SyncRequest } from "@timecalendar/client-core/sync"

import { ApiError } from "@/api/mutator"

import { createSyncNetwork, type WithAccessToken } from "./network"

jest.mock("@/config/backend-runtime", () => ({
  isBackendRuntimeReady: () => true,
}))
jest.mock("@/api/config", () => ({ getApiBaseUrl: () => "https://api.test" }))

const mockFetch = jest.fn()
global.fetch = mockFetch as never

const REQUEST: SyncRequest = {
  account: "0d521f3a-6c1e-4b7a-9f20-3c5d7e9a1b02",
  epoch: "6f1c2d3e-4a5b-4c6d-8e7f-9a0b1c2d3e4f",
  position: 0,
  sentAt: "2026-10-04T09:12:31Z",
  format: 1,
  changes: [],
}
const ANSWER: SyncAnswer = {
  epoch: REQUEST.epoch!,
  restart: false,
  restores: null,
  results: [],
  records: [],
  position: 3,
  more: false,
  count: 0,
}

const respond = (
  status: number,
  body: unknown,
  headers: Record<string, string> = {},
) =>
  mockFetch.mockResolvedValueOnce({
    status,
    ok: status < 300,
    headers: new Headers({ "content-type": "application/json", ...headers }),
    text: async () => (typeof body === "string" ? body : JSON.stringify(body)),
  })
const refuse = (status: number, code: string, headers = {}) =>
  respond(status, { statusCode: status, code, message: "" }, headers)

/** As the session of the phone does: one more token after a 401. */
const withAccessToken: WithAccessToken = async (call) => {
  try {
    return { status: "answered", value: await call("first") }
  } catch (error) {
    if (!(error instanceof ApiError) || error.status !== 401) throw error
    return { status: "answered", value: await call("second") }
  }
}
const open = (over: Partial<Parameters<typeof createSyncNetwork>[0]> = {}) =>
  createSyncNetwork({ withAccessToken, isOnline: () => true, ...over })

beforeEach(() => {
  mockFetch.mockReset()
  jest.spyOn(console, "log").mockImplementation(() => undefined)
})

it("sends the request with the session and the version of the app", async () => {
  respond(200, ANSWER)
  await expect(open().sync(REQUEST)).resolves.toEqual({
    status: "ok",
    answer: ANSWER,
  })
  const [url, { method, headers, body }] = mockFetch.mock.calls[0]
  expect([method, url]).toEqual(["POST", "https://api.test/v1/sync"])
  expect(headers.Authorization).toBe("Bearer first")
  expect(headers["TimeCalendar-Client"]).toMatch(/^TimeCalendar\//)
  expect(JSON.parse(body)).toEqual(REQUEST)
})

it("asks again once with a new token after a 401, then says so", async () => {
  refuse(401, "UNAUTHENTICATED")
  respond(200, ANSWER)
  await expect(open().sync(REQUEST)).resolves.toMatchObject({ status: "ok" })
  expect(mockFetch.mock.calls[1][1].headers.Authorization).toBe("Bearer second")

  refuse(401, "UNAUTHENTICATED")
  refuse(401, "UNAUTHENTICATED")
  await expect(open().sync(REQUEST)).resolves.toMatchObject({
    code: "UNAUTHENTICATED",
  })
})

it.each([
  [413, "TOO_LARGE"],
  [426, "UPDATE_REQUIRED"],
  [410, "ACCOUNT_DELETED"],
  [503, "SYNC_PAUSED"],
  [503, "NOT_OFFERED"],
])("gives the engine our refusal: %i %s", async (status, code) => {
  refuse(status, code)
  await expect(open().sync(REQUEST)).resolves.toEqual({
    status: "error",
    code,
    retryAfter: null,
  })
})

it("gives the time to wait", async () => {
  refuse(429, "TOO_MANY_REQUESTS", { "Retry-After": "42" })
  await expect(open().sync(REQUEST)).resolves.toMatchObject({ retryAfter: 42 })
})

describe("an answer that is not ours", () => {
  const LATER = { status: "none", isOffline: false }
  const PAGE = "<html><body>Welcome to the hotel</body></html>"

  it.each<[string, () => void]>([
    [
      "the page of a hotel Wi-Fi, with 200",
      () => respond(200, PAGE, { "content-type": "text/html" }),
    ],
    ["the same page without its type", () => respond(200, PAGE)],
    ["JSON of somebody else, with 200", () => respond(200, { login: "/wifi" })],
    ["an empty 200", () => respond(200, "")],
    ["a proxy that is down", () => respond(502, "Bad Gateway")],
    ["413 from a proxy", () => respond(413, PAGE)],
    ["503 without a code of ours", () => respond(503, { statusCode: 503 })],
    ["a code we do not know", () => refuse(503, "SOMETHING_NEW")],
    [
      "a code of ours with another status",
      () => refuse(400, "ACCOUNT_DELETED"),
    ],
    ["a name that every object has", () => refuse(400, "constructor")],
    ["no answer", () => mockFetch.mockRejectedValueOnce(new TypeError("x"))],
  ])("is later: %s", async (_, answer) => {
    answer()
    await expect(open().sync(REQUEST)).resolves.toEqual(LATER)
  })

  it("says when the phone is offline", async () => {
    mockFetch.mockRejectedValueOnce(new TypeError("Network request failed"))
    await expect(
      open({ isOnline: () => false }).sync(REQUEST),
    ).resolves.toEqual({ status: "none", isOffline: true })
  })

  it.each(["none", "later"] as const)(
    "asks nothing without a token (%s)",
    async (status) => {
      const network = open({ withAccessToken: async () => ({ status }) })
      await expect(network.sync(REQUEST)).resolves.toEqual(LATER)
      expect(mockFetch).not.toHaveBeenCalled()
    },
  )
})

it("reads and starts an account, and looks for its calendars", async () => {
  const account = { id: REQUEST.account, createdAt: "2026-10-04T09:12:31Z" }
  const opened = { person: "p", status: "open", account }
  const none = { person: "p", status: "none", account: null }
  const network = open()

  respond(200, none)
  await expect(network.readAccount()).resolves.toEqual({
    status: "ok",
    answer: none,
  })
  respond(200, opened)
  await expect(network.startAccount({ person: "p" })).resolves.toEqual({
    status: "ok",
    answer: opened,
  })
  respond(200, { matches: [] })
  await expect(
    network.matchCalendars({ account: account.id, tokens: ["a"] }),
  ).resolves.toEqual({ status: "ok", answer: { matches: [] } })
  expect(
    mockFetch.mock.calls.map(([url, { method, body }]) => [method, url, body]),
  ).toEqual([
    ["GET", "https://api.test/v1/account", undefined],
    ["POST", "https://api.test/v1/account", '{"person":"p"}'],
    [
      "POST",
      "https://api.test/v1/account/calendar-matches",
      JSON.stringify({ account: account.id, tokens: ["a"] }),
    ],
  ])

  // An account without its id would be joined under no name.
  respond(200, { person: "p", status: "open", account: null })
  await expect(network.readAccount()).resolves.toMatchObject({ status: "none" })
})
