import { http, HttpResponse } from "msw"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { ERROR_STATUS, type ErrorCode } from "@timecalendar/client-core/sync"
import {
  ALICE,
  BOB,
  sessionFixtures,
} from "@/lib/session/testing/sessionFixtures"
import { UnavailableError } from "@/lib/session/unavailable"
import { server } from "@/test/msw"
import {
  askAccount,
  endSession,
  readIsOffered,
  readSession,
} from "./account.server"

const URL = "*/v1/account"
const LATER = { status: "none", isOffline: false }

const refuse = (code: ErrorCode, headers = {}) =>
  HttpResponse.json({ code }, { status: ERROR_STATUS[code], headers })

const setUp = async () => {
  const fixtures = sessionFixtures()
  const { sessions } = fixtures
  const id = await sessions.start(fixtures.signedIn(), false, null)
  const ask = (person = ALICE, session: string | null = id) =>
    askAccount(
      sessions,
      session,
      person,
      ({ status }) => typeof status === "string",
      (accounts) => accounts.getAccount(),
    )
  return { ...fixtures, id, ask }
}

/** Our API; returns the tokens it was asked with. */
const answerWith = (answer: () => Response) => {
  const tokens: (string | null)[] = []
  server.use(
    http.get(URL, ({ request }) => {
      tokens.push(request.headers.get("authorization"))
      return answer()
    }),
  )
  return tokens
}

describe("a request about the account", () => {
  it("goes to our API with the token of the session", async () => {
    const { ask, fake } = await setUp()
    const getSpy = vi.spyOn(fake.redis, "get")
    const tokens = answerWith(() => HttpResponse.json({ status: "none" }))
    expect(await ask()).toEqual({ status: "ok", answer: { status: "none" } })
    expect(tokens).toEqual(["Bearer access-alice-1"])
    // Session is read and decrypted once, then reused by callAccountApi.
    expect(getSpy).toHaveBeenCalledOnce()
  })

  it("never uses the session of somebody else than the page shows", async () => {
    const { ask } = await setUp()
    const tokens = answerWith(() => HttpResponse.json({ status: "none" }))
    expect(await ask(BOB)).toMatchObject({ code: "OTHER_ACCOUNT" })
    expect(tokens).toEqual([])
  })

  it("says that the session is over only when the login server ended it", async () => {
    const { ask, loginServer, wait } = await setUp()
    answerWith(() => refuse("UNAUTHENTICATED"))
    // A new token is refused too: the fault is ours, and nobody signs out.
    expect(await ask()).toEqual(LATER)

    wait(600_000)
    loginServer.refresh.mockRejectedValueOnce(
      new UnavailableError("login server"),
    )
    expect(await ask()).toEqual(LATER)
    loginServer.refresh.mockResolvedValueOnce(null)
    expect(await ask()).toMatchObject({ code: "UNAUTHENTICATED" })
    expect(await ask(ALICE, null)).toMatchObject({ code: "UNAUTHENTICATED" })
  })

  it("gives how long to wait, and takes no answer that is not ours", async () => {
    const { ask } = await setUp()
    answerWith(() => refuse("TOO_MANY_REQUESTS", { "retry-after": "40" }))
    expect(await ask()).toEqual({
      status: "error",
      code: "TOO_MANY_REQUESTS",
      retryAfter: 40,
    })
    for (const answer of [
      () => HttpResponse.html("<p>Welcome to the hotel</p>"),
      () => HttpResponse.json({ statusCode: 503 }, { status: 503 }),
      () => HttpResponse.json(null),
    ]) {
      answerWith(answer)
      expect(await ask()).toEqual(LATER)
    }
  })

  it("waits while the sessions cannot be read", async () => {
    const { ask, fake, sessions, id } = await setUp()
    vi.spyOn(fake.redis, "get").mockRejectedValue(new Error("away"))
    expect(await ask()).toEqual(LATER)
    expect(await readSession(sessions, id)).toEqual({ status: "unknown" })
  })
})

describe("the session", () => {
  it("says who signed in and how", async () => {
    const { sessions, signedIn } = await setUp()
    const google = await sessions.start(
      { ...signedIn(), method: "google" },
      false,
      null,
    )
    expect(await readSession(sessions, google)).toEqual({
      status: "signedIn",
      identity: { person: ALICE, method: "google", address: null },
      isAppleConfirmed: false,
    })
    expect(await readSession(sessions, null)).toEqual({ status: "signedOut" })
  })

  it("is ended by its own student alone", async () => {
    const { sessions, id, fake } = await setUp()
    expect(await endSession(sessions, id, BOB)).toBe(true)
    expect(await sessions.read(id)).not.toBeNull()
    vi.spyOn(fake.redis, "set").mockRejectedValueOnce(new Error("away"))
    expect(await endSession(sessions, id, ALICE)).toBe(false)
    expect(await endSession(sessions, id, ALICE)).toBe(true)
    expect(await sessions.read(id)).toBeNull()
    expect(await endSession(sessions, null, ALICE)).toBe(true)
  })
})

describe("whether to offer signing in", () => {
  const configure = (body: object, status = 200) =>
    server.use(
      http.get("*/v1/client-configuration", () =>
        HttpResponse.json(body, { status }),
      ),
    )
  const configuration = (offered: boolean) => ({
    sync: { enabled: true, minimumVersion: null },
    signIn: { offered, minimumVersion: null },
    newAccounts: { enabled: true },
    repeat: { offered: !offered, minimumVersion: null },
  })
  beforeEach(() => configure({}, 500))
  afterEach(() => vi.useRealTimers())

  it("follows the switch, and keeps the last answer when there is none", async () => {
    vi.useFakeTimers()
    expect(await readIsOffered()).toBe(false)
    configure(configuration(true))
    expect(await readIsOffered()).toBe(true)
    vi.advanceTimersByTime(60_001)
    configure({}, 500)
    expect(await readIsOffered()).toBe(true)
    configure(configuration(false))
    expect(await readIsOffered()).toBe(false)
  })
})
