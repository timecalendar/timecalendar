import { log, recordError } from "@react-native-firebase/crashlytics"
import { onlineManager } from "@tanstack/react-query"
import { IDENTITIES } from "@timecalendar/client-core/sync/testing"

import type { LoginSession } from "@/api/login-server"
import { ApiError } from "@/api/mutator"
import { SECURE_KEYS } from "@/storage/secure"
import {
  answerNext,
  asked,
  breakSecureStore,
  checkLogs,
  fetchMock,
  pass,
  recordLogs,
  refreshed,
  refusal,
  repairSecureStore,
  resetLoginServer,
  secureItems,
  secureStoreMock,
} from "@/test-support/login-server"

import { eraseIdentity, readIdentity, writeIdentity } from "./identity"
import { createPhoneSession } from "./phone-session"

jest.mock(
  "expo-secure-store",
  () =>
    jest.requireActual<typeof import("@/test-support/login-server")>(
      "@/test-support/login-server",
    ).secureStoreMock,
)

const mockIssuer = jest.fn(() => "https://login.test/realms/one")
jest.mock("./login-settings", () => ({ getIssuer: () => mockIssuer() }))

const LEA = IDENTITIES.google
const SESSION: LoginSession = {
  issuer: "https://login.test/realms/one",
  clientId: "timecalendar-mobile",
  refreshToken: "refresh-1",
}
const TOKENS = {
  accessToken: "access-1",
  refreshToken: "refresh-1",
  idToken: null,
  expiresIn: 300,
}

const stored = () =>
  (
    JSON.parse(secureItems.get(SECURE_KEYS.phoneSession) ?? "{}") as Partial<
      typeof SESSION
    >
  ).refreshToken

/** The next start of an app where Léa signed in before. */
function restart() {
  secureItems.set(SECURE_KEYS.phoneSession, JSON.stringify(SESSION))
  writeIdentity(LEA)
  return createPhoneSession()
}

beforeEach(() => {
  jest.useFakeTimers()
  resetLoginServer()
  eraseIdentity()
  onlineManager.setOnline(true)
  mockIssuer.mockReturnValue(SESSION.issuer)
  recordLogs(log, recordError)
  jest.spyOn(globalThis, "fetch").mockImplementation(fetchMock)
})

afterEach(() => {
  // No token in any log, whatever the test did.
  checkLogs(/refresh-|access|never to be logged|lea\.m/)
  jest.useRealTimers()
})

describe("a phone where nobody signed in", () => {
  it("contacts nobody and writes nothing", async () => {
    const session = createPhoneSession()
    expect(session.getState()).toEqual({ status: "signedOut" })
    expect(await session.start()).toBe(true)
    expect(await session.getAccessToken()).toEqual({ status: "none" })
    expect(await session.read()).toBeNull()
    expect(asked).toEqual([])
    expect(secureStoreMock.setItemAsync).not.toHaveBeenCalled()
  })
})

describe("the refresh of the tokens", () => {
  it("asks once for two callers at the same time", async () => {
    const session = restart()
    answerNext(refreshed("refresh-2"))
    const both = await Promise.all([
      session.getAccessToken(),
      session.getAccessToken(),
    ])
    const token = { status: "token", token: "access of refresh-2" }
    expect(both).toEqual([token, token])
    expect(asked).toEqual([
      {
        url: `${SESSION.issuer}/protocol/openid-connect/token`,
        form: {
          grant_type: "refresh_token",
          client_id: "timecalendar-mobile",
          refresh_token: "refresh-1",
        },
      },
    ])
    expect(await session.getAccessToken()).toEqual(token)
    expect(asked).toHaveLength(1)
  })

  it("asks again when the access token is about to end", async () => {
    const session = restart()
    answerNext(refreshed("refresh-2"), refreshed("refresh-3"))
    await session.getAccessToken()
    await pass(271_000)
    await session.getAccessToken()
    expect(asked.map(({ form }) => form["refresh_token"])).toEqual([
      "refresh-1",
      "refresh-2",
    ])
  })

  it("saves the new token before anybody gets what came with it", async () => {
    const session = restart()
    answerNext(refreshed("refresh-2"))
    let saved: string | undefined
    await session.getAccessToken().then(() => (saved = stored()))
    expect(saved).toBe("refresh-2")
    expect(secureStoreMock.setItemAsync).toHaveBeenLastCalledWith(
      SECURE_KEYS.phoneSession,
      expect.any(String),
      { keychainAccessible: 7 },
    )
  })

  it("repeats with the same token when the answer was lost, twice at most", async () => {
    const session = restart()
    answerNext(null, null, refreshed("refresh-2"))
    const token = session.getAccessToken()
    await pass(1_000)
    await pass(3_000)
    expect(await token).toMatchObject({ status: "token" })
    expect(asked.map(({ form }) => form["refresh_token"])).toEqual(
      Array(3).fill("refresh-1"),
    )

    await pass(300_000)
    answerNext(null, null, null, refreshed("never asked"))
    const later = session.getAccessToken()
    await pass(1_000)
    await pass(3_000)
    await pass(60_000)
    expect(await later).toEqual({ status: "later" })
    expect(asked).toHaveLength(6)
    expect(session.getState().status).toBe("signedIn")
  })

  it("does not repeat once the network is gone", async () => {
    const session = restart()
    answerNext(null)
    const token = session.getAccessToken()
    await pass()
    onlineManager.setOnline(false)
    await pass(10_000)
    expect(await token).toEqual({ status: "later" })
    expect(asked).toHaveLength(1)
    // Offline, a phone does not even try.
    expect(await session.getAccessToken()).toEqual({ status: "later" })
    expect(asked).toHaveLength(1)
  })

  it.each([
    ["a server in trouble", { status: 500, body: {} }],
    ["a gateway", { status: 503, body: "<html>" }],
    ["the page of a Wi-Fi", { status: 200, body: "<html>" }],
    ["too many requests", { status: 429, body: {} }],
    ["another error", refusal("invalid_client", 401)],
    ["an error of the request", refusal("invalid_request")],
    ["a 400 without a reason", { status: 400, body: {} }],
  ])("keeps the session after %s", async (_name, answer) => {
    const session = restart()
    answerNext(answer)
    expect(await session.getAccessToken()).toEqual({ status: "later" })
    expect(asked).toHaveLength(1)
    expect(session.getState()).toEqual({ status: "signedIn", identity: LEA })
    expect(stored()).toBe("refresh-1")
  })

  it("ends the session on invalid_grant only, and still says whose it was", async () => {
    const session = restart()
    const listener = jest.fn()
    session.subscribe(listener)
    answerNext(refusal("invalid_grant"))
    expect(await session.getAccessToken()).toEqual({ status: "none" })
    const ended = { status: "ended", identity: LEA }
    expect(session.getState()).toEqual(ended)
    expect(listener).toHaveBeenCalledTimes(1)
    expect(secureItems.size).toBe(0)

    const next = createPhoneSession()
    await next.start()
    expect(next.getState()).toEqual(ended)
    expect(await next.getAccessToken()).toEqual({ status: "none" })
    expect(asked).toHaveLength(1)
  })
})

describe("a call to our server", () => {
  it("refreshes once after a 401, and calls again with the new token", async () => {
    const session = restart()
    answerNext(refreshed("refresh-2"), refreshed("refresh-3"))
    const call = jest
      .fn<Promise<string>, [string]>()
      .mockRejectedValueOnce(new ApiError(401, undefined))
      .mockResolvedValue("done")
    expect(await session.withAccessToken(call)).toEqual({
      status: "answered",
      value: "done",
    })
    expect(call.mock.calls).toEqual([
      ["access of refresh-2"],
      ["access of refresh-3"],
    ])
  })

  it("lets a second 401 stand, and stays signed in", async () => {
    const session = restart()
    answerNext(refreshed("refresh-2"), refreshed("refresh-3"))
    const refused = new ApiError(401, undefined)
    const call = jest.fn(() => Promise.reject(refused))
    await expect(session.withAccessToken(call)).rejects.toBe(refused)
    expect(call).toHaveBeenCalledTimes(2)
    expect(session.getState().status).toBe("signedIn")
  })

  // What our server answers while the login server is down: 503, with no code of ours.
  it.each([500, 503])(
    "keeps the session after a %p, for later",
    async (status) => {
      const session = restart()
      answerNext(refreshed("refresh-2"))
      const trouble = new ApiError(status, undefined)
      const call = jest.fn(() => Promise.reject(trouble))
      await expect(session.withAccessToken(call)).rejects.toBe(trouble)
      expect(call).toHaveBeenCalledTimes(1)
      expect(asked).toHaveLength(1)
      expect(session.getState()).toEqual({ status: "signedIn", identity: LEA })
      expect(stored()).toBe("refresh-2")
    },
  )

  it("starts one refresh for two calls refused together", async () => {
    const session = restart()
    answerNext(refreshed("refresh-2"), refreshed("refresh-3"))
    const call = (token: string) =>
      token === "access of refresh-2"
        ? Promise.reject(new ApiError(401, undefined))
        : Promise.resolve(token)
    await Promise.all([
      session.withAccessToken(call),
      session.withAccessToken(call),
    ])
    expect(asked).toHaveLength(2)
  })

  it("does not call without a token", async () => {
    const call = jest.fn()
    expect(await createPhoneSession().withAccessToken(call)).toEqual({
      status: "none",
    })
    expect(call).not.toHaveBeenCalled()
  })
})

describe("a secure storage that cannot be read or written", () => {
  it("cannot tell: signs nobody out, erases nothing, and asks again", async () => {
    const session = restart()
    breakSecureStore("read")
    expect(await session.start()).toBe(false)
    expect(await session.getAccessToken()).toEqual({ status: "later" })
    await expect(session.read()).rejects.toThrow()
    expect(session.getState()).toEqual({ status: "signedIn", identity: LEA })
    expect(stored()).toBe("refresh-1")
    expect(asked).toEqual([])

    repairSecureStore()
    answerNext(refreshed("refresh-2"))
    expect(await session.getAccessToken()).toMatchObject({ status: "token" })
  })

  it("keeps the new token in memory until it is saved, and asks for no other", async () => {
    const session = restart()
    breakSecureStore("write")
    answerNext(refreshed("refresh-2"), refreshed("refresh-3"))
    expect(await session.getAccessToken()).toEqual({ status: "later" })
    expect(await session.getAccessToken()).toEqual({ status: "later" })
    expect(asked).toHaveLength(1)

    repairSecureStore()
    expect(await session.getAccessToken()).toMatchObject({ status: "token" })
    expect(asked).toHaveLength(1)
    expect(stored()).toBe("refresh-2")
  })

  it("refuses a sign-in it cannot keep, and keeps the session from before", async () => {
    const session = restart()
    await session.start()
    breakSecureStore("write")
    const other = { ...SESSION, refreshToken: "refresh-9" }
    expect(await session.save(other, IDENTITIES.apple, TOKENS)).toBe(false)
    expect(session.getState()).toEqual({ status: "signedIn", identity: LEA })
    expect(readIdentity()).toEqual(LEA)

    repairSecureStore()
    expect(await session.read()).toEqual(SESSION)
  })
})

describe("what an installation finds at its first start", () => {
  it("erases the token that an iPhone kept after an uninstall", async () => {
    restart()
    eraseIdentity()
    const session = createPhoneSession()
    expect(session.getState()).toEqual({ status: "signedOut" })
    await session.start()
    expect(session.getState()).toEqual({ status: "signedOut" })
    expect(secureItems.size).toBe(0)
    expect(asked).toEqual([])
  })

  it("asks to sign in again on a phone where the data was copied without the token", async () => {
    writeIdentity(LEA)
    const session = createPhoneSession()
    await session.start()
    expect(session.getState()).toEqual({ status: "ended", identity: LEA })
    expect(asked).toEqual([])
  })

  it("forgets a session of another login server, and sends it nowhere", async () => {
    const session = restart()
    mockIssuer.mockReturnValue("https://login.test/realms/two")
    await session.start()
    expect(session.getState()).toEqual({ status: "signedOut" })
    expect(readIdentity()).toBeNull()
    expect(secureItems.size).toBe(0)
    expect(asked).toEqual([])
  })

  it("asks to sign in again when what was kept cannot be understood", async () => {
    const session = restart()
    secureItems.set(SECURE_KEYS.phoneSession, "{")
    await session.start()
    expect(session.getState().status).toBe("ended")
  })
})

describe("signing in and out", () => {
  it("keeps the session for the next start, with its first access token", async () => {
    const session = createPhoneSession()
    await session.start()
    expect(await session.save(SESSION, LEA, TOKENS)).toBe(true)
    expect(session.getState()).toEqual({ status: "signedIn", identity: LEA })
    expect(await session.getAccessToken()).toEqual({
      status: "token",
      token: "access-1",
    })
    expect(asked).toEqual([])
    expect(await createPhoneSession().read()).toEqual(SESSION)
  })

  it("leaves no name beside a new token when it is cut in the middle", async () => {
    const session = restart()
    await session.start()
    let resume = () => {}
    secureStoreMock.setItemAsync.mockImplementationOnce((key, value) => {
      expect(readIdentity()).toBeNull()
      secureItems.set(key, value)
      return new Promise<void>((resolve) => (resume = resolve))
    })
    const saving = session.save(SESSION, IDENTITIES.apple, TOKENS)
    await pass()

    // The app was killed here. The next start:
    const next = createPhoneSession()
    await next.start()
    expect(next.getState()).toEqual({ status: "signedOut" })
    expect(secureItems.size).toBe(0)
    resume()
    await saving
  })

  it.each([
    ["signed out", false],
    ["ended", true],
  ])("is %s again when the last sign-in is undone", async (_name, hadEnded) => {
    const session = restart()
    if (hadEnded) {
      answerNext(refusal("invalid_grant"))
      await session.getAccessToken()
    } else await session.forget()
    const before = session.getState()
    expect(before.status).toBe(hadEnded ? "ended" : "signedOut")

    await session.save(SESSION, IDENTITIES.google, TOKENS)
    await session.forget()
    session.showEndedAgain()
    expect(session.getState()).toEqual(before)
    expect(stored()).toBeUndefined()
    const next = createPhoneSession()
    await next.start()
    expect(next.getState()).toEqual(before)
  })

  it("forgets everything, and drops a refresh under way", async () => {
    const session = restart()
    let answer = (_: Response) => {}
    fetchMock.mockImplementationOnce(
      () => new Promise((resolve) => (answer = resolve)),
    )
    const token = session.getAccessToken()
    await pass()
    await session.forget()
    const { status, body } = refreshed("refresh-2")
    answer({
      status,
      text: () => Promise.resolve(JSON.stringify(body)),
    } as Response)
    expect(await token).toEqual({ status: "later" })
    expect(session.getState()).toEqual({ status: "signedOut" })
    expect(secureItems.size).toBe(0)
    expect(readIdentity()).toBeNull()
    expect(await session.getAccessToken()).toEqual({ status: "none" })
  })
})
