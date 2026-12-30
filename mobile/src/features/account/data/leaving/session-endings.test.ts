import { revokeSession } from "@/api/login-server"
import { setDataRemoval } from "@/config/data-removal"
import { recordUnknownError } from "@/firebase"
import { SECURE_KEYS } from "@/storage/secure"
import { secrets, secureStore } from "@/test-support/phone-stores"

import { endPhoneSession } from "./phone-session"
import {
  endSessions,
  holdSessionToEnd,
  rememberSessionToEnd,
  resetSessionEndingsCacheForTests,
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
  resetSessionEndingsCacheForTests()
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

describe("empty SecureStore IPC caching", () => {
  it("reads SecureStore once on cold start and skips IPC on foreground resumes and reconnects", async () => {
    const getItemSpy = jest.spyOn(secureStore, "getItemAsync")
    getItemSpy.mockClear()

    // Cold start + 5 foreground resumes + 3 reconnects = 9 endSessions() calls.
    for (let i = 0; i < 9; i++) {
      await endSessions()
    }

    expect(getItemSpy).toHaveBeenCalledTimes(1)
    expect(server).not.toHaveBeenCalled()
    getItemSpy.mockRestore()
  })

  it("invalidates the empty cache immediately on rememberSessionToEnd and re-caches after ending", async () => {
    const getItemSpy = jest.spyOn(secureStore, "getItemAsync")
    getItemSpy.mockClear()

    // Initial cold-start read caches empty.
    await endSessions()
    await endSessions()
    expect(getItemSpy).toHaveBeenCalledTimes(1)

    // Signing out invalidates the cache so the session is persisted and ended.
    await rememberSessionToEnd(session("signed-out"))
    await endSessions()
    expect(server).toHaveBeenCalledWith(session("signed-out"))
    expect(waiting()).toEqual([])

    // Once cleared, subsequent resumes skip SecureStore IPC again.
    const callsAfterEnd = getItemSpy.mock.calls.length
    await endSessions()
    await endSessions()
    expect(getItemSpy).toHaveBeenCalledTimes(callsAfterEnd)
    getItemSpy.mockRestore()
  })

  it("does not falsely cache empty when rememberSessionToEnd runs during an in-flight cold-start read", async () => {
    let resolveColdRead!: (value: string | null) => void
    const getItemSpy = jest.spyOn(secureStore, "getItemAsync")
    getItemSpy.mockReturnValueOnce(
      new Promise<string | null>((resolve) => {
        resolveColdRead = resolve
      }),
    )

    const coldPass = endSessions()
    const remembered = rememberSessionToEnd(session("concurrent"))
    resolveColdRead(null)
    await Promise.all([coldPass, remembered])

    await endSessions()
    expect(server).toHaveBeenCalledWith(session("concurrent"))
    expect(waiting()).toEqual([])
    getItemSpy.mockRestore()
  })
})
