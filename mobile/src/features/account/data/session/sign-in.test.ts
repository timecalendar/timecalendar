import { log, recordError } from "@react-native-firebase/crashlytics"
import { onlineManager } from "@tanstack/react-query"
import { getPerson } from "@timecalendar/client-core/sync"
import { openAuthSessionAsync } from "expo-web-browser"
import { createHash } from "node:crypto"

import { endSessions } from "@/features/account/data/leaving/session-endings"
import {
  answerNext,
  asked,
  breakSecureStore,
  checkLogs,
  fetchMock,
  pass,
  recordLogs,
  resetLoginServer,
  secureItems,
} from "@/test-support/login-server"

import { eraseIdentity } from "./identity"
import { createPhoneSession } from "./phone-session"
import { createSignIn } from "./sign-in"

jest.mock(
  "expo-secure-store",
  () =>
    jest.requireActual<typeof import("@/test-support/login-server")>(
      "@/test-support/login-server",
    ).secureStoreMock,
)
jest.mock("expo-application", () => ({ applicationId: "app.test" }))
jest.mock("expo-web-browser", () => ({ openAuthSessionAsync: jest.fn() }))
jest.mock("expo-crypto", () => {
  const crypto = jest.requireActual<typeof import("node:crypto")>("node:crypto")
  return {
    CryptoDigestAlgorithm: { SHA256: "sha256" },
    CryptoEncoding: { BASE64: "base64" },
    randomUUID: () => crypto.randomUUID(),
    getRandomBytes: (count: number) =>
      new Uint8Array(crypto.randomBytes(count)),
    digestStringAsync: (algorithm: string, text: string) =>
      Promise.resolve(
        crypto.createHash(algorithm).update(text).digest("base64"),
      ),
  }
})
const ISSUER = "https://login.test/realms/one"
const mockIssuer = jest.fn(() => "https://login.test/realms/one")
jest.mock("@/features/environment/data", () => ({
  getEffectiveBackendEnvironment: () => "local",
}))
jest.mock("@/config/oidc", () => ({
  ...jest.requireActual<object>("@/config/oidc"),
  resolveOidcIssuer: () => mockIssuer(),
}))

const open = jest.mocked(openAuthSessionAsync)
const UP = { status: 200, body: {} }
const RETURN = "app.test://oauth/callback"

type Page = { address: string; query: Record<string, string> }
const pages: Page[] = []

const base64 = (value: object) =>
  Buffer.from(JSON.stringify(value)).toString("base64url")

/** `name` is what a log must never have in it. */
const accessToken = (name: string, sub = "léa") =>
  `${base64({})}.${base64({ iss: ISSUER, sub })}.${name}`

/** What the login server gives for a code, for the page opened last. */
const tokens = (claims: object = {}) => ({
  status: 200,
  body: {
    access_token: accessToken("access-1"),
    refresh_token: "refresh-1",
    expires_in: 300,
    id_token: `${base64({})}.${base64({
      iss: ISSUER,
      aud: "timecalendar-mobile",
      sub: "léa",
      nonce: pages.at(-1)?.query["nonce"],
      iat: Date.now() / 1_000,
      email: "lea.m@example.fr",
      ...claims,
    })}.signature`,
  },
})

const back = (values: Record<string, string> = {}) =>
  `${RETURN}?${new URLSearchParams({
    state: pages.at(-1)?.query["state"] ?? "",
    session_state: "s",
    iss: ISSUER,
    code: "code-1",
    ...values,
  })}`

type Close = Awaited<ReturnType<typeof openAuthSessionAsync>>
/** The browser: `end` gets what the student did, when the page is open. */
const browse = (end: () => Close | Promise<Close>) =>
  open.mockImplementation((address) => {
    pages.push({
      address: address.split("?")[0] ?? "",
      query: Object.fromEntries(new URL(address).searchParams),
    })
    return Promise.resolve(end())
  })
const comeBack = (values?: Record<string, string>, claims?: object) =>
  browse(() => {
    answerNext(tokens(claims))
    return { type: "success", url: back(values) }
  })

const exchanges = () =>
  asked.filter(({ form }) => form["grant_type"] === "authorization_code")
const revoked = () => asked.filter(({ url }) => url.endsWith("/revoke"))

function newApp() {
  const session = createPhoneSession()
  return { session, signIn: createSignIn(session) }
}

beforeEach(() => {
  jest.useFakeTimers()
  resetLoginServer()
  eraseIdentity()
  pages.length = 0
  open.mockReset()
  onlineManager.setOnline(true)
  mockIssuer.mockReturnValue(ISSUER)
  recordLogs(log, recordError)
  jest.spyOn(globalThis, "fetch").mockImplementation(fetchMock)
  answerNext(UP)
})

afterEach(() => {
  // No token, code, address with a query or address of a student in any log.
  checkLogs(/refresh-1|access-1|code-1|\?|lea\.m/)
  jest.useRealTimers()
})

describe("the page of the login server", () => {
  it("is asked for a code with PKCE, a state and a nonce of its own", async () => {
    comeBack()
    const { signIn } = newApp()
    expect(await signIn.signIn("email")).toBe("signedIn")
    const [page] = pages
    expect(page?.address).toBe(`${ISSUER}/protocol/openid-connect/auth`)
    expect(page?.query).toEqual({
      client_id: "timecalendar-mobile",
      redirect_uri: RETURN,
      response_type: "code",
      scope: "openid email offline_access",
      state: expect.stringMatching(/^[0-9a-f]{64}$/),
      nonce: expect.stringMatching(/^[0-9a-f]{64}$/),
      code_challenge: expect.stringMatching(/^[\w-]{43}$/),
      code_challenge_method: "S256",
      max_age: "0",
      ui_locales: "en",
    })
    expect(open).toHaveBeenCalledWith(expect.any(String), RETURN)

    // The verifier sent with the code is the one of the challenge.
    const [exchange] = exchanges()
    expect(exchange?.form).toEqual({
      grant_type: "authorization_code",
      client_id: "timecalendar-mobile",
      redirect_uri: RETURN,
      code: "code-1",
      code_verifier: expect.stringMatching(/^[0-9a-f]{64}$/),
    })
    expect(
      createHash("sha256")
        .update(exchange?.form["code_verifier"] ?? "")
        .digest("base64url"),
    ).toBe(page?.query["code_challenge"])
  })

  it.each(["google", "apple"] as const)("opens %s directly", async (method) => {
    comeBack({}, { identity_provider: method })
    const { session, signIn } = newApp()
    expect(await signIn.signIn(method)).toBe("signedIn")
    expect(pages[0]?.query["kc_idp_hint"]).toBe(method)
    expect(session.getState()).toEqual({
      status: "signedIn",
      identity: {
        person: getPerson(ISSUER, "léa"),
        method,
        address: "lea.m@example.fr",
      },
    })
    expect(await session.read()).toMatchObject({ refreshToken: "refresh-1" })
    expect([...secureItems.keys()]).toEqual(["phoneSession.session"])
  })

  it("opens once for two taps", async () => {
    comeBack()
    const { signIn } = newApp()
    const both = [signIn.signIn("google"), signIn.signIn("apple")]
    expect(signIn.getStatus()).toEqual({ method: "google", result: null })
    expect(await Promise.all(both)).toEqual(["signedIn", "signedIn"])
    expect(pages).toHaveLength(1)
    expect(exchanges()).toHaveLength(1)
    expect(signIn.getStatus()).toEqual({ method: null, result: "signedIn" })
    signIn.clearResult()
    expect(signIn.getStatus()).toEqual({ method: null, result: null })
  })
})

describe("the return address", () => {
  it.each([
    ["no code", { code: "" }, "failed"],
    ["another login server", { iss: "https://evil.test/realms/one" }, "failed"],
    ["back on an error page", { error: "access_denied" }, "closed"],
    ["another error", { error: "server_error", code: "" }, "failed"],
  ])("sends no code after %s", async (_name, values, result) => {
    browse(() => ({ type: "success", url: back(values) }))
    const { session, signIn } = newApp()
    expect(await signIn.signIn("google")).toBe(result)
    expect(exchanges()).toEqual([])
    expect(session.getState().status).toBe("signedOut")
  })

  it("does not end the visit with another state, whose own return still counts", async () => {
    browse(() => ({ type: "success", url: back({ state: "made-up" }) }))
    const { session, signIn } = newApp()
    const closed = signIn.signIn("google")
    await pass(1_000)
    expect(await closed).toBe("closed")
    expect(exchanges()).toEqual([])
    expect(session.getState().status).toBe("signedOut")

    answerNext(UP)
    const signedIn = signIn.signIn("google")
    await pass(200)
    answerNext(tokens())
    expect((await signIn.receive(back()))?.isAwaited).toBe(true)
    await pass(1_000)
    expect(await signedIn).toBe("signedIn")
  })

  it("is refused when nobody asked for it, and the real one still works", async () => {
    let close = (_: Close) => {}
    browse(() => new Promise((resolve) => (close = resolve)))
    const { signIn } = newApp()
    const result = signIn.signIn("google")
    await pass()
    for (const url of [
      `${RETURN}?state=made-up&code=stolen`,
      `${RETURN}?code=stolen`,
      RETURN,
      "app.test://account?state=x&code=stolen",
      "other.app://oauth/callback?state=x&code=stolen",
    ]) {
      expect(await signIn.receive(url)).toBeNull()
    }
    expect(exchanges()).toEqual([])

    answerNext(tokens())
    close({ type: "success", url: back() })
    expect(await result).toBe("signedIn")
  })

  it("is used once, given twice by the system or repeated later", async () => {
    comeBack()
    const { signIn } = newApp()
    expect(await signIn.signIn("google")).toBe("signedIn")
    await signIn.receive(back())
    expect(exchanges()).toHaveLength(1)

    // Another start of the app: nothing is left to answer.
    const next = newApp()
    expect(await next.signIn.receive(back())).toBeNull()
    expect(exchanges()).toHaveLength(1)
  })

  it.each([
    ["an hour later", 59 * 60_000, "signedIn"],
    ["after more than an hour", 61 * 60_000, undefined],
    ["with a clock that went back", -60_000, undefined],
  ])("answers its sign-in %s: %s ms, %s", async (_name, ms, result) => {
    browse(() => new Promise(() => {}))
    void newApp().signIn.signIn("google")
    await pass()
    jest.setSystemTime(Date.now() + ms)
    answerNext(tokens())
    expect(await (await newApp().signIn.receive(back()))?.result).toBe(result)
  })

  it("finishes the sign-in after the app was killed", async () => {
    browse(() => new Promise(() => {}))
    void newApp().signIn.signIn("apple")
    await pass()

    const { session, signIn } = newApp()
    const seen = jest.fn()
    signIn.subscribe(() => seen(signIn.getStatus()))
    answerNext(
      tokens({
        email: "noreply@privaterelay.appleid.com",
        identity_provider: "apple",
      }),
    )
    const visit = await signIn.receive(back())
    expect(visit?.isAwaited).toBe(false)
    expect(await visit?.result).toBe("signedIn")
    await pass()
    expect(seen.mock.calls).toEqual([
      [{ method: "apple", result: null }],
      [{ method: null, result: "signedIn" }],
    ])
    expect(session.getState()).toMatchObject({
      status: "signedIn",
      identity: { method: "apple", address: null },
    })
  })

  it("says nothing about a page the student closed", async () => {
    browse(() => ({ type: "dismiss" }) as Close)
    const { signIn } = newApp()
    const result = signIn.signIn("email")
    await pass(1_000)
    expect(await result).toBe("closed")
  })

  it("is awaited a moment when Android says closed too early", async () => {
    browse(() => ({ type: "dismiss" }) as Close)
    const { signIn } = newApp()
    const result = signIn.signIn("email")
    await pass(200)
    answerNext(tokens())
    expect((await signIn.receive(back()))?.isAwaited).toBe(true)
    await pass(1_000)
    expect(await result).toBe("signedIn")
  })

  it("is refused when the app has changed server meanwhile", async () => {
    browse(() => {
      mockIssuer.mockReturnValue("https://login.test/realms/two")
      return { type: "success", url: back() }
    })
    expect(await newApp().signIn.signIn("google")).toBe("failed")
    expect(exchanges()).toEqual([])
  })
})

describe("who signed in", () => {
  // The page of the email offers Google and Apple too, and the other way round.
  it.each([
    ["email", "google", "google"],
    ["apple", undefined, "email"],
    ["email", "apple", "apple"],
    ["email", "a new one", "email"],
  ] as const)(
    "after the button %s, says what the login server says: %s",
    async (button, provider, method) => {
      comeBack({}, { identity_provider: provider })
      const { session, signIn } = newApp()
      await signIn.signIn(button)
      expect(session.getState()).toMatchObject({ identity: { method } })
    },
  )

  it.each([
    ["another nonce", { nonce: "replayed" }],
    ["another application", { aud: "other" }],
    ["another login server", { iss: "https://evil.test" }],
    ["no subject", { sub: undefined }],
  ])("is refused with %s, and that session is ended", async (_name, claims) => {
    comeBack({}, claims)
    const { session, signIn } = newApp()
    expect(await signIn.signIn("google")).toBe("failed")
    expect(session.getState().status).toBe("signedOut")
    await pass()
    expect(revoked().map(({ form }) => form["token"])).toEqual(["refresh-1"])
  })

  it.each([
    ["two hours off, a wrong time zone", 2, "signedIn"],
    ["a day late", 24, "wrongClock"],
    ["a day early", -24, "wrongClock"],
  ])("with a clock %s", async (_name, hours, result) => {
    comeBack({}, { iat: Date.now() / 1_000 + hours * 3_600 })
    const { signIn } = newApp()
    expect(await signIn.signIn("google")).toBe(result)
    await pass()
    expect(revoked()).toHaveLength(result === "signedIn" ? 0 : 1)
  })

  it("is not signed in when the phone cannot keep the session", async () => {
    browse(() => {
      answerNext(tokens())
      return { type: "success", url: back() }
    })
    const { session, signIn } = newApp()
    const save = jest.spyOn(session, "save").mockResolvedValue(false)
    expect(await signIn.signIn("google")).toBe("failed")
    expect(save).toHaveBeenCalled()
    await pass()
    expect(revoked()).toHaveLength(1)
  })
})

describe("the confirmation with Apple before a deletion", () => {
  async function signedIn() {
    const app = newApp()
    comeBack()
    await app.signIn.signIn("apple")
    app.signIn.clearResult()
    const before = {
      state: app.session.getState(),
      session: await app.session.read(),
    }
    answerNext(UP)
    return { ...app, before }
  }

  /** Apple's page ends with a session of its own. */
  const confirmAs = (claims: object = {}) =>
    browse(() => {
      const { status, body } = tokens(claims)
      answerNext({
        status,
        body: {
          ...body,
          access_token: accessToken("access-1b"),
          refresh_token: "refresh-1b",
        },
      })
      return { type: "success", url: back() }
    })

  const OK = { status: 200, body: "" }

  it("gives the new token, and leaves the session of the phone as it is", async () => {
    const { session, signIn, before } = await signedIn()
    const seen = jest.fn()
    signIn.subscribe(seen)
    confirmAs()
    expect(await signIn.confirmWithApple()).toEqual({
      status: "confirmed",
      token: accessToken("access-1b"),
      end: expect.any(Function),
    })
    expect(pages[1]?.query).toMatchObject({
      kc_idp_hint: "apple",
      max_age: "0",
    })
    expect(session.getState()).toEqual(before.state)
    expect(await session.read()).toEqual(before.session)
    // No screen takes it for a sign-in.
    expect(seen).not.toHaveBeenCalled()
  })

  it("keeps the new session open until the deletion is over", async () => {
    const { signIn } = await signedIn()
    confirmAs()
    const confirmation = await signIn.confirmWithApple()
    if (confirmation.status !== "confirmed") throw new Error("Not confirmed")

    // The app comes back in front while our server deletes.
    await endSessions()
    expect(revoked()).toEqual([])

    answerNext(OK)
    confirmation.end()
    await pass()
    expect(revoked().map(({ form }) => form["token"])).toEqual(["refresh-1b"])
    confirmation.end()
    await endSessions()
    expect(revoked()).toHaveLength(1)
  })

  it("refuses another person of Apple, and ends their session at once", async () => {
    const { session, signIn, before } = await signedIn()
    confirmAs({ sub: "tom" })
    const result = signIn.confirmWithApple()
    await pass()
    expect(await result).toEqual({ status: "otherPerson" })
    await pass()
    expect(revoked().map(({ form }) => form["token"])).toEqual(["refresh-1b"])
    expect(session.getState()).toEqual(before.state)
    expect(await session.read()).toEqual(before.session)
  })

  it("confirms nothing with a clock far off", async () => {
    const { signIn } = await signedIn()
    confirmAs({ iat: Date.now() / 1_000 - 86_400 })
    expect(await signIn.confirmWithApple()).toEqual({ status: "failed" })
    await pass()
    expect(revoked()).toHaveLength(1)
  })

  it("asks to sign in first when the session is over", async () => {
    const { session, signIn } = await signedIn()
    await session.forget()
    const before = pages.length
    expect(await signIn.confirmWithApple()).toEqual({ status: "signInFirst" })
    expect(pages).toHaveLength(before)
  })

  it("never gives the answer of one sheet to another one", async () => {
    const { signIn } = await signedIn()
    let close = (_: Close) => {}
    browse(() => new Promise((resolve) => (close = resolve)))
    const first = signIn.confirmWithApple()
    await pass()
    const second = signIn.confirmWithApple()
    await pass()
    expect(pages).toHaveLength(2)

    answerNext(UP)
    confirmAs()
    close({ type: "success", url: back({ error: "access_denied" }) })
    expect(await first).toEqual({ status: "refused" })
    expect(await second).toMatchObject({ status: "confirmed" })
    expect(pages).toHaveLength(3)
  })

  it("never gives a confirmation twice, nor to the next student", async () => {
    const { session, signIn } = await signedIn()
    confirmAs()
    const ofLea = await signIn.confirmWithApple()
    if (ofLea.status !== "confirmed") throw new Error("Not confirmed")
    const returnOfLea = back()
    answerNext({ status: 200, body: "" })
    ofLea.end()
    await pass()

    await session.forget()
    answerNext(UP)
    comeBack({}, { sub: "tom" })
    expect(await signIn.signIn("apple")).toBe("signedIn")
    answerNext(UP)
    // Android gives the last return again when the page opens.
    browse(() => ({ type: "success", url: returnOfLea }))
    const ofTom = signIn.confirmWithApple()
    await pass(1_000)
    expect(await ofTom).toEqual({ status: "refused" })
    expect(await (await signIn.receive(returnOfLea))?.result).toBe("failed")
  })

  it("waits for its own return after the one of another visit", async () => {
    const { signIn } = await signedIn()
    confirmAs()
    await signIn.confirmWithApple()
    const old = back()
    answerNext(UP)
    browse(() => ({ type: "success", url: old }))
    const second = signIn.confirmWithApple()
    await pass(200)
    answerNext(tokens())
    await signIn.receive(back())
    await pass(1_000)
    const confirmation = await second
    if (confirmation.status !== "confirmed") throw new Error("Not confirmed")
    expect(confirmation.token).toBe(accessToken("access-1"))
    answerNext({ status: 200, body: "" })
    confirmation.end()
    await pass()
  })

  it("asks nothing of a student who signed in while the sheet waited", async () => {
    const { session, signIn } = await signedIn()
    let close = (_: Close) => {}
    browse(() => new Promise((resolve) => (close = resolve)))
    const first = signIn.confirmWithApple()
    await pass()
    const second = signIn.confirmWithApple()
    await session.forget()
    close({ type: "success", url: back({ error: "access_denied" }) })
    await first
    expect(await second).toEqual({ status: "failed" })
    expect(pages).toHaveLength(2)
  })

  it.each([
    ["Apple says no", { error: "access_denied" }, "refused"],
    ["the answer is wrong", { error: "server_error" }, "failed"],
  ] as const)("confirms nothing when %s", async (_name, values, status) => {
    const { session, signIn, before } = await signedIn()
    browse(() => ({ type: "success", url: back(values) }))
    expect(await signIn.confirmWithApple()).toEqual({ status })
    expect(session.getState()).toEqual(before.state)
  })

  it("confirms nothing for a closed page, nor offline", async () => {
    const { signIn } = await signedIn()
    browse(() => ({ type: "cancel" }) as Close)
    const closed = signIn.confirmWithApple()
    await pass(1_000)
    expect(await closed).toEqual({ status: "refused" })
    onlineManager.setOnline(false)
    expect(await signIn.confirmWithApple()).toEqual({ status: "failed" })
  })

  it("drops a return after the app was killed: nothing is deleted by itself", async () => {
    const { signIn } = await signedIn()
    browse(() => new Promise(() => {}))
    void signIn.confirmWithApple()
    await pass()

    const next = newApp()
    const before = asked.length
    const visit = await next.signIn.receive(back())
    expect(await visit?.result).toBe("closed")
    expect(asked).toHaveLength(before)
    expect(next.signIn.getStatus()).toEqual({ method: null, result: null })
    expect(next.session.getState().status).toBe("signedIn")
  })
})

it("ends an unused session at the next connection when the server is away", async () => {
  comeBack({}, { nonce: "replayed" })
  expect(await newApp().signIn.signIn("google")).toBe("failed")
  await pass()
  expect(revoked()).toHaveLength(1)
  answerNext({ status: 200, body: "" })
  await endSessions()
  expect(revoked()).toHaveLength(2)
  await endSessions()
  expect(revoked()).toHaveLength(2)
})

it("signs nobody in when the phone was signed out, or its copy put back, under the page", async () => {
  const { session, signIn } = newApp()
  browse(async () => {
    await session.forget()
    return { type: "success", url: back() }
  })
  expect(await signIn.signIn("google")).toBe("failed")
  expect(exchanges()).toEqual([])
  expect(session.getState().status).toBe("signedOut")
  // The next one works.
  answerNext(UP)
  comeBack()
  expect(await signIn.signIn("google")).toBe("signedIn")
})

describe("without a login server", () => {
  it("opens no page and contacts nobody offline", async () => {
    onlineManager.setOnline(false)
    expect(await newApp().signIn.signIn("google")).toBe("offline")
    expect(open).not.toHaveBeenCalled()
    expect(asked).toEqual([])
  })

  it.each([
    ["in trouble", { status: 503, body: "" }],
    ["unreachable", null],
  ])("opens no page when it is %s", async (_name, answer) => {
    resetLoginServer()
    answerNext(answer)
    expect(await newApp().signIn.signIn("google")).toBe("unavailable")
    expect(open).not.toHaveBeenCalled()
  })

  it("says that it is unavailable when it stops before the tokens", async () => {
    browse(() => ({ type: "success", url: back() }))
    expect(await newApp().signIn.signIn("google")).toBe("unavailable")
  })

  it("fails without a page when the phone cannot keep the attempt", async () => {
    breakSecureStore("write")
    expect(await newApp().signIn.signIn("google")).toBe("failed")
    expect(open).not.toHaveBeenCalled()
  })
})
