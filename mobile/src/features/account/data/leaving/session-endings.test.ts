import { revokeSession } from "@/api/login-server"
import { setDataRemoval } from "@/config/data-removal"
import { recordUnknownError } from "@/firebase"
import { SECURE_KEYS } from "@/storage/secure"
import { secrets } from "@/test-support/phone-stores"

import { endPhoneSession, setPhoneSession } from "./phone-session"
import { endSessions, rememberSessionToEnd } from "./session-endings"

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

it("signs the phone out even when the token cannot be read", async () => {
  const forget = jest.fn(() => Promise.resolve())
  setPhoneSession({ read: () => Promise.reject(new Error("locked")), forget })
  await endPhoneSession()
  expect(forget).toHaveBeenCalledTimes(1)
  expect(recordUnknownError).toHaveBeenCalledTimes(1)
})
