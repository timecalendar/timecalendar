import { revokeSession } from "@/api/login-server"
import { setDataRemoval } from "@/config/data-removal"
import { recordUnknownError } from "@/firebase"
import { SECURE_KEYS } from "@/storage/secure"
import { secrets } from "@/test-support/phone-stores"

import { endPhoneSession } from "./phone-session"
import {
  endSessions,
  holdSessionToEnd,
  rememberSessionToEnd,
} from "./session-endings"

jest.mock(
  "expo-secure-store",
  () =>
    jest.requireActual<typeof import("@/test-support/phone-stores")>(
      "@/test-support/phone-stores",
    ).secureStore,
)
jest.mock("@/api/login-server", () => ({ revokeSession: jest.fn() }))
jest.mock("@/firebase", () => ({ recordUnknownError: jest.fn() }))

const server = jest.mocked(revokeSession)

const session = (refreshToken: string) => ({
  issuer: "https://login.example/realms/students",
  clientId: "timecalendar-mobile",
  refreshToken,
})

const waiting = () =>
  (
    JSON.parse(secrets.get(SECURE_KEYS.sessionsToEnd) ?? "[]") as {
      refreshToken: string
    }[]
  ).map(({ refreshToken }) => refreshToken)

beforeEach(() => {
  secrets.clear()
  jest.clearAllMocks()
  setDataRemoval("none")
  server.mockResolvedValue(200)
})

it("never contacts the login server on a phone where nobody signed out", async () => {
  await endSessions()
  await endPhoneSession()
  await endSessions()
  expect(server).not.toHaveBeenCalled()
})

it.each([
  ["ended", 200, [], 0],
  ["refused for good", 400, [], 1],
  ["no answer", null, ["a"], 0],
  ["the server is down", 503, ["a"], 0],
  ["too many requests", 429, ["a"], 0],
])("%s", async (_, status, left, reported) => {
  server.mockResolvedValue(status)
  await rememberSessionToEnd(session("a"))
  await endSessions()
  expect(waiting()).toEqual(left)
  expect(recordUnknownError).toHaveBeenCalledTimes(reported)
})

it("keeps a session added while another one ends", async () => {
  await rememberSessionToEnd(session("a"))
  server.mockImplementationOnce(async () => {
    await rememberSessionToEnd(session("b"))
    return 200
  })
  await endSessions()
  expect(waiting()).toEqual(["b"])
  await endSessions()
  expect(waiting()).toEqual([])
})

describe("a session that our server still uses", () => {
  it("waits until it is let go, whatever ends the others", async () => {
    const release = await holdSessionToEnd(session("held"))
    await rememberSessionToEnd(session("a"))
    await endSessions()
    expect(server.mock.calls).toEqual([[session("a")]])
    expect(waiting()).toEqual(["held"])

    release()
    await endSessions()
    expect(waiting()).toEqual([])
    release()
    await endSessions()
    expect(server).toHaveBeenCalledTimes(2)
  })

  it("ends at the next start when the app was killed meanwhile", async () => {
    await holdSessionToEnd(session("held"))
    // The module of the next start: nothing in memory comes with it.
    let nextStart = { endSessions }
    jest.isolateModules(() => {
      nextStart =
        jest.requireActual<typeof import("./session-endings")>(
          "./session-endings",
        )
    })
    expect(nextStart.endSessions).not.toBe(endSessions)
    await nextStart.endSessions()
    expect(server).toHaveBeenCalledWith(session("held"))
    expect(waiting()).toEqual([])
  })
})
