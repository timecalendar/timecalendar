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

const settle = () => new Promise((resolve) => setImmediate(resolve))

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

describe("a call during a pass that has read its list", () => {
  /** The login server answers for the first session when the test says so. */
  async function startPass() {
    let answer = (_: number) => {}
    server.mockReturnValueOnce(new Promise((resolve) => (answer = resolve)))
    await rememberSessionToEnd(session("a"))
    const pass = endSessions()
    await settle()
    expect(server.mock.calls).toEqual([[session("a")]])
    return { pass, answer }
  }

  it("ends the session that was let go meanwhile", async () => {
    const release = await holdSessionToEnd(session("held"))
    const { pass, answer } = await startPass()
    release()
    answer(200)
    await pass
    await settle()
    expect(server.mock.calls.at(-1)).toEqual([session("held")])
    expect(waiting()).toEqual([])
  })

  it("ends the session of a student who signs out meanwhile", async () => {
    const { answer } = await startPass()
    await rememberSessionToEnd(session("b"))
    const second = endSessions()
    const third = endSessions()
    answer(200)
    await Promise.all([second, third])
    expect(server.mock.calls).toEqual([[session("a")], [session("b")]])
    expect(waiting()).toEqual([])
  })

  it("asks once more and no longer, when the answer is always later", async () => {
    server.mockResolvedValue(null)
    const { answer } = await startPass()
    const second = endSessions()
    answer(503)
    await second
    await settle()
    expect(server).toHaveBeenCalledTimes(2)
    expect(waiting()).toEqual(["a"])
  })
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
