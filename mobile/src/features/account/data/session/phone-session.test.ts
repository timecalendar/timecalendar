import { log, recordError } from "@react-native-firebase/crashlytics"
import { onlineManager } from "@tanstack/react-query"
import { IDENTITIES } from "@timecalendar/client-core/sync/testing"

import type { LoginSession } from "@/api/login-server"
import { ApiError } from "@/api/mutator"
import { getString, STORAGE_KEYS } from "@/storage"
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

import {
  eraseIdentity,
  hasSessionEnded,
  readIdentity,
  writeIdentity,
} from "./identity"
import { createPhoneSession } from "./phone-session"

jest.mock(
  "expo-secure-store",
  () =>
    jest.requireActual<typeof import("@/test-support/login-server")>(
      "@/test-support/login-server",
    ).secureStoreMock,
)

/** Asked before each change of the disk. False: a full phone refuses it. */
const mockAccepts = jest.fn((_change: "set" | "remove") => true)
jest.mock("@/storage", () => {
  const storage = jest.requireActual<typeof import("@/storage")>("@/storage")
  return {
    ...storage,
    setString: (key: string, value: string) => {
      if (!mockAccepts("set")) throw new Error("The disk is full")
      storage.setString(key, value)
    },
    // MMKV answers false here, and throws nothing.
    remove: (key: string) => {
      if (mockAccepts("remove")) storage.remove(key)
    },
  }
})

const mockIssuer = jest.fn(() => "https://login.test/realms/one")
jest.mock("./login-settings", () => ({ getIssuer: () => mockIssuer() }))

/** She joined her account: this phone no longer has her fingerprint. */
const LEA = { ...IDENTITIES.google, person: "" }
/** The same student, just signed in. */
const NEW_LEA = IDENTITIES.google
const SESSION: LoginSession = {
  issuer: "https://login.test/realms/one",
  clientId: "timecalendar-mobile",
  refreshToken: "refresh-1",
}
const NEXT: LoginSession = { ...SESSION, refreshToken: "refresh-9" }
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

/** What the login server will be told to end. */
const toEnd = () =>
  (
    JSON.parse(secureItems.get(SECURE_KEYS.sessionsToEnd) ?? "[]") as Partial<
      typeof SESSION
    >[]
  ).map(({ refreshToken }) => refreshToken)

/** The next start of an app where Léa signed in before. */
function restart() {
  secureItems.set(SECURE_KEYS.phoneSession, JSON.stringify(SESSION))
  writeIdentity(LEA)
  return createPhoneSession()
}

beforeEach(() => {
  jest.useFakeTimers()
  mockAccepts.mockReset().mockReturnValue(true)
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
  it("ends the session that an iPhone kept after an uninstall", async () => {
    restart()
    eraseIdentity()
    const session = createPhoneSession()
    expect(session.getState()).toEqual({ status: "signedOut" })
    await session.start()
    expect(session.getState()).toEqual({ status: "signedOut" })
    expect(toEnd()).toEqual(["refresh-1"])
    expect(stored()).toBeUndefined()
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
    expect(stored()).toBeUndefined()
    expect(asked).toEqual([])
  })

  it("asks to sign in again when what was kept cannot be understood", async () => {
    const session = restart()
    secureItems.set(SECURE_KEYS.phoneSession, "{")
    await session.start()
    expect(session.getState().status).toBe("ended")
  })
})

// The return of a sign-in can open the app: the session is saved while the start reads
// secure storage, where the session of the student before may still be.
describe("a sign-in that crosses the start of the app", () => {
  const MAX = IDENTITIES.apple
  const NEW: LoginSession = { ...SESSION, refreshToken: "refresh-9" }

  /** Every read gives `found`, once released. */
  function holdReads(found: string | null) {
    const read = secureStoreMock.getItemAsync.getMockImplementation()!
    let answer = (_: string | null) => {}
    let fail = (_: Error) => {}
    const held = new Promise<string | null>((resolve, reject) => {
      answer = resolve
      fail = reject
    })
    held.catch(() => undefined)
    secureStoreMock.getItemAsync.mockImplementation(() => held)
    const letGo = async (settle: () => void) => {
      secureStoreMock.getItemAsync.mockImplementation(read)
      settle()
      await pass()
    }
    return {
      release: () => letGo(() => answer(found)),
      refuse: () => letGo(() => fail(new Error("Secure storage: refused"))),
    }
  }

  /** The next write reaches the storage once released. */
  function holdNextWrite() {
    let release = () => {}
    const held = new Promise<void>((resolve) => (release = resolve))
    secureStoreMock.setItemAsync.mockImplementationOnce((key, value) =>
      held.then(() => void secureItems.set(key, value)),
    )
    return () => release()
  }

  async function expectNewSession(
    session: ReturnType<typeof createPhoneSession>,
  ) {
    expect(session.getState()).toEqual({ status: "signedIn", identity: MAX })
    expect(await session.read()).toEqual(NEW)
    expect(readIdentity()).toEqual(MAX)
    expect(stored()).toBe("refresh-9")
    // What the next refresh sends, and keeps for good.
    answerNext(refreshed("refresh-10"))
    await session.getAccessToken("access-1")
    expect(asked.map(({ form }) => form["refresh_token"])).toEqual([
      "refresh-9",
    ])
    expect(stored()).toBe("refresh-10")
  }

  const OLD = JSON.stringify(SESSION)
  const CASES = [
    ["a phone that is signed in", OLD, true],
    ["a token without a name", OLD, false],
    ["a name without a token", null, true],
    ["nothing", null, false],
  ] as const

  function open(found: string | null, hasName: boolean) {
    if (found) secureItems.set(SECURE_KEYS.phoneSession, found)
    if (hasName) writeIdentity(LEA)
    return createPhoneSession()
  }

  describe.each(CASES)("over %s", (_name, found, hasName) => {
    it.each(["the save, then the start", "the start, then the save"])(
      "keeps the new student, the read ending last: %s",
      async (order) => {
        const session = open(found, hasName)
        const { release } = holdReads(found)
        const isSaveFirst = order.startsWith("the save")
        if (!isSaveFirst) void session.start()
        const saved = session.save(NEW, MAX, TOKENS)
        if (isSaveFirst) void session.start()
        expect(await saved).toBe(true)
        await release()
        await expectNewSession(session)
      },
    )

    it.each(["the save, then the start", "the start, then the save"])(
      "keeps the new student, the read ending during the write: %s",
      async (order) => {
        const session = open(found, hasName)
        const { release } = holdReads(found)
        const finishWrite = holdNextWrite()
        const isSaveFirst = order.startsWith("the save")
        if (!isSaveFirst) void session.start()
        const saved = session.save(NEW, MAX, TOKENS)
        if (isSaveFirst) void session.start()
        await pass()
        await release()
        finishWrite()
        expect(await saved).toBe(true)
        await pass()
        await expectNewSession(session)
      },
    )
  })

  it("does not read again when a read that started before it fails", async () => {
    const session = open(OLD, true)
    const { refuse } = holdReads(OLD)
    const finishWrite = holdNextWrite()
    const started = session.start()
    const saved = session.save(NEW, MAX, TOKENS)
    await pass()
    await refuse()
    expect(await started).toBe(false)
    // The old token is still there: a read now would find it.
    expect(await session.start()).toBe(true)
    finishWrite()
    expect(await saved).toBe(true)
    await expectNewSession(session)
  })

  it("finds the session from before again when the new one cannot be kept", async () => {
    const session = open(OLD, true)
    const { release } = holdReads(OLD)
    breakSecureStore("write")
    const saved = session.save(NEW, MAX, TOKENS)
    void session.start()
    expect(await saved).toBe(false)
    await release()
    repairSecureStore()
    expect(session.getState()).toEqual({ status: "signedIn", identity: LEA })
    expect(await session.read()).toEqual(SESSION)
    expect(readIdentity()).toEqual(LEA)
  })
})

describe("signing in and out", () => {
  it("keeps the session for the next start, with its first access token", async () => {
    const session = createPhoneSession()
    await session.start()
    expect(await session.save(SESSION, NEW_LEA, TOKENS)).toBe(true)
    expect(session.getState()).toEqual({
      status: "signedIn",
      identity: NEW_LEA,
    })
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
    expect(stored()).toBeUndefined()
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

    await session.save(NEXT, IDENTITIES.apple, TOKENS)
    // The app may be killed before the student cancels.
    const next = createPhoneSession()
    await next.start()
    expect(next.getState()).toEqual({
      status: "signedIn",
      identity: IDENTITIES.apple,
    })
    const undone = next.undoSignIn()
    // At once: a kill now finds nobody who has not joined.
    expect(next.getState()).toEqual(before)
    const killed = createPhoneSession()
    await killed.start()
    expect(killed.getState()).toEqual(before)
    await undone
    expect(stored()).toBeUndefined()
    expect(toEnd()).toContain("refresh-9")
  })

  it("drops the fingerprint once the student has joined", async () => {
    const session = createPhoneSession()
    await session.save(NEXT, IDENTITIES.apple, TOKENS)
    session.markJoined(session.getState())
    const joined = { ...IDENTITIES.apple, person: "" }
    expect(session.getState()).toEqual({ status: "signedIn", identity: joined })
    expect(getString(STORAGE_KEYS.phoneSessionIdentity)).not.toMatch(
      IDENTITIES.apple.person,
    )
    const next = createPhoneSession()
    await next.start()
    expect(next.getState()).toEqual({ status: "signedIn", identity: joined })
    // An account to start again is not a sign-in to undo.
    await next.undoSignIn()
    expect(stored()).toBe("refresh-9")
  })

  it("undoes a sign-in that joined nothing when its session is refused", async () => {
    const session = createPhoneSession()
    await session.save(NEXT, IDENTITIES.apple, TOKENS)
    answerNext(refusal("invalid_grant"))
    await session.getAccessToken("access-1")
    expect(session.getState()).toEqual({ status: "signedOut" })
  })

  it("does not touch a sign-in made while the one before leaves", async () => {
    const session = restart()
    await session.start()
    const leaving = session.forget()
    const saving = session.save(NEXT, IDENTITIES.apple, TOKENS)
    await Promise.all([leaving, saving])
    expect(session.getState()).toEqual({
      status: "signedIn",
      identity: IDENTITIES.apple,
    })
    expect(stored()).toBe("refresh-9")
    expect(toEnd()).toEqual(["refresh-1"])
  })

  it("ends the session that another sign-in takes the place of", async () => {
    const session = restart()
    await session.start()
    await session.save(NEXT, IDENTITIES.apple, TOKENS)
    await pass()
    expect(toEnd()).toEqual(["refresh-1"])
  })

  it("signs out even when the token cannot be read", async () => {
    const session = restart()
    breakSecureStore("read")
    await session.forget()
    expect(session.getState()).toEqual({ status: "signedOut" })
    expect(readIdentity()).toBeNull()
    expect(stored()).toBeUndefined()
  })

  it("gives a call of the student before no token of the next one", async () => {
    const session = restart()
    let answer = (_: Error) => {}
    const call = jest.fn(
      () => new Promise<string>((_, reject) => (answer = reject)),
    )
    answerNext(refreshed("refresh-2"))
    const first = session.withAccessToken(call)
    await pass()
    await session.save(NEXT, IDENTITIES.apple, TOKENS)
    answer(new ApiError(401, undefined))
    expect(await first).toEqual({ status: "later" })
    expect(call).toHaveBeenCalledTimes(1)
  })

  describe("while the next sign-in is being kept", () => {
    /** Léa has a token, and the session of the next student waits to be written. */
    async function open() {
      const session = restart()
      answerNext(refreshed("refresh-2"))
      const token = await session.getAccessToken()
      let end = (_?: Error) => {}
      secureStoreMock.setItemAsync.mockImplementationOnce(
        (key, value) =>
          new Promise((resolve, reject) => {
            end = (error) => {
              if (error) return reject(error)
              secureItems.set(key, value)
              resolve()
            }
          }),
      )
      const student = session.getState()
      const saved = session.save(NEXT, IDENTITIES.apple, TOKENS)
      await pass()
      return {
        session,
        student,
        token,
        saved,
        end: (error?: Error) => end(error),
      }
    }

    it("gives nobody a token", async () => {
      const { session, saved, end } = await open()
      const call = jest.fn()
      expect(session.isSaving()).toBe(true)
      expect(await session.getAccessToken()).toEqual({ status: "later" })
      expect(await session.withAccessToken(call)).toEqual({ status: "later" })
      end()
      expect(await saved).toBe(true)
      expect(session.isSaving()).toBe(false)
      expect(call).not.toHaveBeenCalled()
      expect(await session.getAccessToken()).toMatchObject({
        token: "access-1",
      })
    })

    it("writes nothing about a joining of the student before", async () => {
      const session = createPhoneSession()
      await session.save(SESSION, NEW_LEA, TOKENS)
      const student = session.getState()
      let end = () => {}
      secureStoreMock.setItemAsync.mockImplementationOnce(
        () => new Promise((resolve) => (end = resolve)),
      )
      const saved = session.save(NEXT, IDENTITIES.apple, TOKENS)
      await pass()
      session.markJoined(student)
      expect(readIdentity()).toBeNull()
      end()
      await saved
      // Nor after it: that joining is not the one of this student.
      session.markJoined(student)
      expect(readIdentity()).toEqual(IDENTITIES.apple)
      expect(session.getState()).toMatchObject({ identity: IDENTITIES.apple })
    })

    it("gives back all of the student before when it fails", async () => {
      const { session, student, token, saved, end } = await open()
      end(new Error("Secure storage: write refused"))
      expect(await saved).toBe(false)
      expect(session.getState()).toBe(student)
      expect(readIdentity()).toEqual(LEA)
      // The same token, without asking for another one.
      expect(await session.getAccessToken()).toEqual(token)
      expect(asked).toHaveLength(1)
      expect(await session.read()).toEqual({
        ...SESSION,
        refreshToken: "refresh-2",
      })
    })

    it("refuses another one", async () => {
      const { session, saved, end } = await open()
      const other = { ...SESSION, refreshToken: "refresh-8" }
      expect(await session.save(other, NEW_LEA, TOKENS)).toBe(false)
      end()
      expect(await saved).toBe(true)
      expect(stored()).toBe("refresh-9")
      expect(readIdentity()).toEqual(IDENTITIES.apple)
    })

    it("lets the student sign out", async () => {
      const { session, saved, end } = await open()
      const left = session.forget()
      end()
      expect(await saved).toBe(false)
      await left
      expect(session.getState()).toEqual({ status: "signedOut" })
      expect(stored()).toBeUndefined()
      expect(readIdentity()).toBeNull()
      expect(toEnd()).toEqual(["refresh-2"])
    })
  })

  describe("on a phone that refuses to write the next name", () => {
    const refuse = (what: "set" | "remove") =>
      mockAccepts.mockImplementation((change) => change !== what)

    it("gives back the name and the token of the student before", async () => {
      const session = restart()
      answerNext(refreshed("refresh-2"))
      const token = await session.getAccessToken()
      const student = session.getState()
      mockAccepts.mockImplementationOnce(() => true) // The name of before leaves.
      mockAccepts.mockImplementationOnce(() => false)
      expect(await session.save(NEXT, IDENTITIES.apple, TOKENS)).toBe(false)
      expect(session.getState()).toBe(student)
      expect(await session.getAccessToken()).toEqual(token)
      expect(asked).toHaveLength(1)
      expect(readIdentity()).toEqual(LEA)
      expect(stored()).toBe("refresh-2")
      expect(toEnd()).toEqual(["refresh-9"])
    })

    it("writes the name of the student before once there is a place", async () => {
      const session = restart()
      await session.start()
      refuse("set")
      expect(await session.save(NEXT, IDENTITIES.apple, TOKENS)).toBe(false)
      expect(session.getState()).toEqual({ status: "signedIn", identity: LEA })
      expect(readIdentity()).toBeNull()
      expect(stored()).toBe("refresh-1")

      mockAccepts.mockReturnValue(true)
      answerNext(refreshed("refresh-2"))
      expect(await session.getAccessToken()).toMatchObject({
        token: "access of refresh-2",
      })
      expect(readIdentity()).toEqual(LEA)
    })

    it("changes nothing when the name of before cannot leave", async () => {
      const session = restart()
      await session.start()
      refuse("remove")
      secureStoreMock.setItemAsync.mockClear()
      expect(await session.save(NEXT, IDENTITIES.apple, TOKENS)).toBe(false)
      expect(session.getState()).toEqual({ status: "signedIn", identity: LEA })
      expect(readIdentity()).toEqual(LEA)
      expect(stored()).toBe("refresh-1")
      expect(secureStoreMock.setItemAsync).not.toHaveBeenCalled()
    })
  })

  describe("signs out on a phone that refuses to erase", () => {
    const refuseName = () =>
      mockAccepts.mockImplementation((change) => change !== "remove")

    it("the name: nobody is signed in, now or at the next start", async () => {
      const session = restart()
      await session.start()
      refuseName()
      await session.forget()
      expect(session.getState()).toEqual({ status: "signedOut" })
      expect(await session.getAccessToken()).toEqual({ status: "none" })
      expect(stored()).toBeUndefined()
      expect(toEnd()).toEqual(["refresh-1"])

      const next = createPhoneSession()
      await next.start()
      expect(next.getState()).toEqual({ status: "ended", identity: LEA })
      expect(await next.getAccessToken()).toEqual({ status: "none" })
      expect(asked).toEqual([])
    })

    it("the name once: it leaves after the tokens", async () => {
      const session = restart()
      mockAccepts.mockImplementationOnce(() => false)
      await session.forget()
      expect(stored()).toBeUndefined()
      expect(readIdentity()).toBeNull()
    })

    it("the name and the tokens: says it, to be asked again", async () => {
      const session = restart()
      await session.start()
      refuseName()
      breakSecureStore("write")
      await expect(session.forget()).rejects.toThrow("still here")
      expect(session.getState()).toEqual({ status: "signedOut" })
      expect(await session.getAccessToken()).toEqual({ status: "none" })

      // The next start of the app, before the first screen.
      repairSecureStore()
      mockAccepts.mockReset().mockReturnValue(true)
      const next = createPhoneSession()
      await next.forget()
      expect(stored()).toBeUndefined()
      expect(readIdentity()).toBeNull()
    })

    it("a session of another login server", async () => {
      const session = restart()
      mockIssuer.mockReturnValue("https://login.test/realms/two")
      refuseName()
      expect(await session.start()).toBe(true)
      expect(session.getState()).toEqual({ status: "signedOut" })
      expect(stored()).toBeUndefined()
    })

    it("the name of a sign-in that is undone", async () => {
      const session = createPhoneSession()
      await session.save(NEXT, IDENTITIES.apple, TOKENS)
      refuseName()
      await session.undoSignIn()
      expect(session.getState()).toEqual({ status: "signedOut" })
      expect(stored()).toBeUndefined()
      mockAccepts.mockReset().mockReturnValue(true)
      const next = createPhoneSession()
      await next.start()
      expect(next.getState()).toEqual({ status: "signedOut" })
      expect(readIdentity()).toBeNull()
    })
  })

  it("replaces a session that was refused and is in secure storage all the same", async () => {
    const session = restart()
    await session.start()
    // Android: the change is in the memory of the storage, and its next write takes it.
    secureStoreMock.setItemAsync.mockImplementationOnce((key, value) => {
      secureItems.set(key, value)
      return Promise.reject(new Error("Secure storage: write refused"))
    })
    expect(await session.save(NEXT, IDENTITIES.apple, TOKENS)).toBe(false)
    expect(stored()).toBe("refresh-1")
    expect(readIdentity()).toEqual(LEA)
    expect(await session.read()).toEqual(SESSION)
  })

  // The phone refuses one change or all of them, from each moment of a sign-in on. After
  // each change, the app may be killed.
  describe("never puts the name of one beside the token of another", () => {
    type Session = ReturnType<typeof createPhoneSession>
    const ended = async () => {
      const session = restart()
      answerNext(refusal("invalid_grant"))
      await session.getAccessToken()
      return session
    }
    const PHONES: [string, () => Session | Promise<Session>][] = [
      ["signed out", createPhoneSession],
      ["whose session ended", ended],
      [
        "signed in",
        async () => {
          const session = restart()
          await session.start()
          return session
        },
      ],
      ["signed in, and not read yet", restart],
      [
        "with a sign-in that has not joined",
        async () => {
          const session = await ended()
          await session.save(SESSION, IDENTITIES.email, TOKENS)
          return session
        },
      ],
    ]

    function checkDisk() {
      const name = readIdentity()
      const token = stored()
      if (!name || !token || hasSessionEnded()) return
      expect([name.method, token === "refresh-9"]).toEqual([
        name.method,
        name.method === IDENTITIES.apple.method,
      ])
    }

    it.each(PHONES)("on a phone %s", async (_name, openPhone) => {
      const write = secureStoreMock.setItemAsync.getMockImplementation()!
      const erase = secureStoreMock.deleteItemAsync.getMockImplementation()!
      const results = new Set<boolean>()
      for (const lasts of [1, Infinity])
        for (let from = 1, isReached = true; isReached; from += 1) {
          resetLoginServer()
          eraseIdentity()
          const session = await openPhone()
          await pass()
          const before = session.getState()
          let changes = 0
          const accepts = () => {
            checkDisk()
            changes += 1
            return changes < from || changes >= from + lasts
          }
          mockAccepts.mockImplementation(accepts)
          const refused = () =>
            Promise.reject(new Error("Secure storage: write refused"))
          secureStoreMock.setItemAsync.mockImplementation((key, value) =>
            accepts() ? write(key, value) : refused(),
          )
          secureStoreMock.deleteItemAsync.mockImplementation((key) =>
            accepts() ? erase(key) : refused(),
          )

          const isSaved = await session.save(NEXT, IDENTITIES.apple, TOKENS)
          await pass()
          checkDisk()
          results.add(isSaved)
          const { status } = session.getState()
          if (isSaved)
            expect(session.getState()).toEqual({
              status: "signedIn",
              identity: IDENTITIES.apple,
            })
          // A session that was replaced before anybody read it has to be made again.
          else if (status === "ended" && before.status === "signedIn")
            expect(session.getState()).toEqual({ ...before, status })
          else expect(session.getState()).toBe(before)

          // There is a place again. The token is the one of the name on the screen.
          mockAccepts.mockReset().mockReturnValue(true)
          secureStoreMock.setItemAsync.mockImplementation(write)
          secureStoreMock.deleteItemAsync.mockImplementation(erase)
          answerNext(refreshed("refresh-2"))
          const token = await session.getAccessToken()
          if (isSaved || status !== "signedIn" || token.status !== "token")
            expect(token).toEqual(
              isSaved
                ? { status: "token", token: "access-1" }
                : { status: "none" },
            )
          else if (asked.length > 0)
            expect(asked.at(-1)!.form["refresh_token"]).toBe("refresh-1")
          checkDisk()

          const next = createPhoneSession()
          await next.start()
          checkDisk()
          if (!isSaved && next.getState().status === "signedIn")
            expect(next.getState()).toEqual(before)
          isReached = changes >= from
        }
      expect([...results].sort()).toEqual([false, true])
    })
  })

  describe("a sign-in that has not joined, over a session that ended", () => {
    async function open() {
      const first = restart()
      answerNext(refusal("invalid_grant"))
      await first.getAccessToken()
      await first.save(NEXT, IDENTITIES.apple, TOKENS)
      let end = (_?: Error) => {}
      secureStoreMock.setItemAsync.mockImplementationOnce(
        (key, value) =>
          new Promise((resolve, reject) => {
            end = (error) => {
              if (error) return reject(error)
              secureItems.set(key, value)
              resolve()
            }
          }),
      )
      const student = first.getState()
      const third = { ...SESSION, refreshToken: "refresh-3" }
      const saved = first.save(third, IDENTITIES.email, TOKENS)
      await pass()
      // Closing the sheet says it now. It is not the moment.
      await first.undoSignIn()
      expect(first.getState()).toBe(student)
      return { session: first, student, saved, end: (e?: Error) => end(e) }
    }
    const back = { status: "ended", identity: LEA }

    it("is not undone during another one, and the third knows who comes back", async () => {
      const { session, saved, end } = await open()
      end()
      expect(await saved).toBe(true)
      expect(session.getState()).toMatchObject({ identity: IDENTITIES.email })
      const next = createPhoneSession()
      await next.start()
      await next.undoSignIn()
      expect(next.getState()).toEqual(back)
      await session.undoSignIn()
      expect(session.getState()).toEqual(back)
    })

    it("knows it too when the third cannot be kept", async () => {
      const { session, student, saved, end } = await open()
      end(new Error("Secure storage: write refused"))
      expect(await saved).toBe(false)
      expect(session.getState()).toBe(student)
      const next = createPhoneSession()
      await next.start()
      expect(next.getState()).toEqual(student)
      await next.undoSignIn()
      expect(next.getState()).toEqual(back)
    })
  })

  it("has joined, even when the disk refuses to say it", async () => {
    const session = createPhoneSession()
    await session.save(NEXT, IDENTITIES.apple, TOKENS)
    mockAccepts.mockReturnValue(false)
    session.markJoined(session.getState())
    expect(session.getState()).toEqual({
      status: "signedIn",
      identity: { ...IDENTITIES.apple, person: "" },
    })
    expect(recordError).toHaveBeenCalled()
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
    expect(stored()).toBeUndefined()
    expect(toEnd()).toEqual(["refresh-1"])
    expect(readIdentity()).toBeNull()
    expect(await session.getAccessToken()).toEqual({ status: "none" })
  })
})
