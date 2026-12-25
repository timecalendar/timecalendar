import { afterEach, beforeEach, describe, expect, it } from "vitest"
import {
  PENDING_APPLE_COOKIE,
  PENDING_COOKIE,
  SESSION_COOKIE,
  expiredSessionCookies,
} from "./cookies.server"
import { LONG_SESSION, SHORT_SESSION } from "./sessionStore.server"
import { fingerprint } from "./sealing.server"
import { beginSignIn, finishSignIn } from "./signIn.server"
import { PERSON_COOKIE, findSignedIn } from "./signedIn"
import {
  ALICE,
  BOB,
  DAY,
  HOUR,
  sessionFixtures,
} from "./testing/sessionFixtures"
import { UnavailableError } from "./unavailable"

const SITE = "https://site.example.test"

const setUp = () => {
  const fixtures = sessionFixtures()
  const cookies = new Map<string, string>()

  const open = async (path: string, headers: Record<string, string> = {}) => {
    const request = new Request(`${SITE}${path}`, {
      headers: {
        ...headers,
        cookie: [...cookies].map((pair) => pair.join("=")).join("; "),
      },
    })
    const answer = path.startsWith("/auth/sign-in")
      ? await beginSignIn(request, fixtures.services)
      : await finishSignIn(request, fixtures.services)
    const lines = answer.headers.getSetCookie()
    for (const line of lines) {
      const [, name = "", value = ""] = /^([^=]+)=([^;]*)/.exec(line) ?? []
      if (value) cookies.set(name, value)
      else cookies.delete(name)
    }
    return {
      status: answer.status,
      location: answer.headers.get("location"),
      headers: answer.headers,
      cookies: lines,
    }
  }
  const sessionId = () => cookies.get(SESSION_COOKIE) ?? null
  /** What a script of the page reads. */
  const signedInHere = () =>
    findSignedIn(`${PERSON_COOKIE}=${cookies.get(PERSON_COOKIE)}`)
  /** Begins a sign-in, in a tab of its own: its answer has this state. */
  const begin = (state: string, path = "/auth/sign-in") => {
    fixtures.loginServer.begin.mockResolvedValueOnce({
      url: `https://login.example.test/auth?state=${state}`,
      pending: { state, nonce: "the-nonce", verifier: "the-verifier" },
    })
    return open(path)
  }
  /** The link to Apple, on a page that shows this session. */
  const appleLink = (id = sessionId()) =>
    `/auth/sign-in?with=apple&session=${fingerprint(id ?? "")}`
  const signIn = async (person = ALICE, name?: string) => {
    fixtures.loginServer.finish.mockResolvedValueOnce(
      fixtures.signedIn(person, name),
    )
    await begin(`${person}-signs-in`)
    await open(`/auth/callback?code=the-code&state=${person}-signs-in`)
    return sessionId() ?? ""
  }
  return {
    ...fixtures,
    cookies,
    open,
    sessionId,
    signedInHere,
    begin,
    appleLink,
    signIn,
  }
}

const CALLBACK = "/auth/callback?code=the-code&state=the-state"

describe("a sign-in", () => {
  it("goes to the login server, then returns to the page with a session", async () => {
    const { open, sessionId, sessions, loginServer, cookies } = setUp()
    const begin = await open("/auth/sign-in?to=/account-deletion/en&lang=en")
    expect(begin.status).toBe(303)
    expect(begin.location).toBe(
      "https://login.example.test/auth?state=the-state",
    )
    expect(loginServer.begin).toHaveBeenCalledWith({
      lang: "en",
      provider: null,
    })
    // The browser keeps the pending sign-in, and cannot read it.
    expect(cookies.get(PENDING_COOKIE)).toBeTruthy()
    expect(cookies.get(PENDING_COOKIE)).not.toContain("the-")

    const end = await open(CALLBACK)
    expect(end.status).toBe(303)
    expect(end.location).toBe("/account-deletion/en")
    expect(cookies.has(PENDING_COOKIE)).toBe(false)
    const id = sessionId()
    expect(id && (await sessions.read(id))?.person).toBe(ALICE)
    for (const { headers } of [begin, end])
      expect(headers.get("cache-control")).toBe("no-store")
  })

  it.each([
    ["google", null, "google"],
    ["apple", null, "apple"],
    // They changed their mind on the page of the login server.
    ["email", "google", "google"],
    ["email", null, "email"],
  ] as const)(
    "goes to %s and keeps how the student signed in",
    async (asked, said, kept) => {
      const { open, sessionId, sessions, loginServer, signedIn } = setUp()
      loginServer.finish.mockResolvedValueOnce({ ...signedIn(), method: said })
      await open(`/auth/sign-in?to=/app&method=${asked}`)
      expect(loginServer.begin).toHaveBeenCalledWith({
        lang: "fr",
        provider: asked === "email" ? null : asked,
      })
      await open(CALLBACK)
      const session = await sessions.read(sessionId() ?? "")
      expect(session?.method).toBe(kept)
    },
  )

  it("sets a cookie that no script reads and that ends with the browser", async () => {
    const { open } = setUp()
    await open("/auth/sign-in")
    const { cookies } = await open(CALLBACK)
    const cookie = cookies.find((line) => line.startsWith(SESSION_COOKIE))
    expect(cookie).toMatch(/^__Host-tc_session=[\w-]{43}; Path=\/; /)
    expect(cookie).toContain("; HttpOnly; Secure; SameSite=Lax")
    expect(cookie).not.toContain("Max-Age")
    expect(cookies.join()).not.toMatch(/access-|refresh-/)
  })

  it.each([
    ["LONG_SESSION", "&stay=1", true, LONG_SESSION],
    ["SHORT_SESSION", "", false, SHORT_SESSION],
  ])(
    "gives the cookie that the page reads the life of the session cookie: %s",
    async (_, stay, isLong, life) => {
      const { open, cookies, sessions, sessionId, signedInHere, wait } = setUp()
      await open(`/auth/sign-in?to=/app${stay}`, {
        "sec-fetch-site": "same-origin",
      })
      const answer = await open(CALLBACK)
      const id = sessionId() ?? ""
      expect(signedInHere()).toEqual({
        person: ALICE,
        signIn: fingerprint(id),
        isLong,
      })
      const [ofPerson, ofSession] = [PERSON_COOKIE, SESSION_COOKIE].map(
        (name) =>
          answer.cookies
            .find((line) => line.startsWith(`${name}=`))
            ?.split("; ")
            .slice(1),
      )
      expect(ofSession).toContain("HttpOnly")
      expect(ofPerson).toEqual(ofSession?.filter((it) => it !== "HttpOnly"))

      // Using the session renews neither cookie.
      const before = new Map(cookies)
      wait(HOUR)
      expect(await sessions.accessToken(id)).not.toBeNull()
      expect(cookies).toEqual(before)
      // It ends by itself: the first answer that knows it clears both.
      wait(life)
      expect(await sessions.read(id)).toBeNull()
      const cleared = expiredSessionCookies()
      for (const [position, name] of [SESSION_COOKIE, PERSON_COOKIE].entries())
        expect(cleared[position]).toMatch(new RegExp(`^${name}=; .*Max-Age=0$`))
    },
  )

  it("writes no address and no name of the login server in the cookie that the page reads", async () => {
    const { open, cookies, loginServer, signedIn } = setUp()
    const claims = { sub: "google|1234", email: "alice@example.test" }
    const access = `e30.${Buffer.from(JSON.stringify(claims)).toString("base64url")}.sign`
    const alice = signedIn()
    loginServer.finish.mockResolvedValue({
      ...alice,
      tokens: { ...alice.tokens, access },
    })
    await open("/auth/sign-in?to=/app")
    await open(CALLBACK)
    const value = cookies.get(PERSON_COOKIE) ?? ""
    // Two fingerprints and a digit: nothing else has room.
    expect(value).toMatch(/^[0-9a-f]{32}\.[\w-]{43}\.[01]$/)
    expect(value).not.toContain(cookies.get(SESSION_COOKIE))
  })

  it("lasts 30 days without use only when a link of this site asks for it", async () => {
    const long = setUp()
    await long.open("/auth/sign-in?to=/app&stay=1", {
      "sec-fetch-site": "same-origin",
    })
    const { cookies } = await long.open(CALLBACK)
    expect(cookies.join()).toMatch(/__Host-tc_session=[^,]*Max-Age=34560000/)
    long.wait(29 * DAY)
    expect(await long.sessions.read(long.sessionId() ?? "")).not.toBeNull()

    for (const [path, site] of [
      ["/auth/sign-in?to=/app&stay=1", "cross-site"],
      ["/auth/sign-in?to=/app&stay=1", "same-site"],
      // A link in a mail or in a chat, then an old browser.
      ["/auth/sign-in?to=/app&stay=1", "none"],
      ["/auth/sign-in?to=/app&stay=1", undefined],
      ["/auth/sign-in?to=/%61ccount-deletion&stay=1", "none"],
      ["/auth/sign-in?to=/account-deletion&stay=1", "same-origin"],
      ["/auth/sign-in?to=/account-deletion/en&stay=1", "same-origin"],
    ] as const) {
      const short = setUp()
      await short.open(path, site && { "sec-fetch-site": site })
      await short.open(CALLBACK)
      short.wait(12 * HOUR)
      expect(await short.sessions.read(short.sessionId() ?? "")).toBeNull()
    }
  })

  // The browser still keeps the account of the student whose session ended.
  it.each([
    ["the same student", ALICE, "same-origin", true],
    ["another student", BOB, "same-origin", false],
    ["the same student from a chat", ALICE, "none", false],
  ])(
    "asked again for one student gives the long session to that one alone: %s",
    async (_, who, site, isLong) => {
      const { open, loginServer, signedIn, signedInHere, ...rest } = setUp()
      loginServer.finish.mockResolvedValue(signedIn(who))
      await open(`/auth/sign-in?to=/app&stay=${ALICE}`, {
        "sec-fetch-site": site,
      })
      const { cookies } = await open(CALLBACK)
      expect(signedInHere()).toMatchObject({ person: who, isLong })
      expect(cookies.join().includes("Max-Age=34560000")).toBe(isLong)
      rest.wait(12 * HOUR)
      const session = await rest.sessions.read(rest.sessionId() ?? "")
      expect(session?.person).toBe(isLong ? who : undefined)
    },
  )

  it("that the student cancels returns to the page, without a word", async () => {
    const { open, sessionId, loginServer } = setUp()
    await open("/auth/sign-in?to=/account-deletion/en")
    const { location } = await open(
      "/auth/callback?error=access_denied&state=the-state",
    )
    expect(location).toBe("/account-deletion/en")
    expect(sessionId()).toBeNull()
    expect(loginServer.finish).not.toHaveBeenCalled()
  })

  it("cancelled leaves a session that was already open", async () => {
    const { open, signIn, appleLink, sessionId, sessions } = setUp()
    await signIn()
    await open(appleLink())
    const { location } = await open(
      "/auth/callback?error=access_denied&state=the-state",
    )
    expect(location).toBe("/account-deletion")
    expect(await sessions.read(sessionId() ?? "")).not.toBeNull()
  })

  it("that this browser did not start is refused", async () => {
    const { open, sessionId, loginServer } = setUp()
    expect((await open(CALLBACK)).location).toBe(
      "/account-deletion?notice=failed",
    )
    await open("/auth/sign-in")
    expect(
      (await open("/auth/callback?code=the-code&state=another")).location,
    ).toBe("/account-deletion?notice=failed")
    expect(loginServer.finish).not.toHaveBeenCalled()
    expect(sessionId()).toBeNull()
  })

  it("with a cookie that somebody changed is refused", async () => {
    const { open, cookies, loginServer } = setUp()
    await open("/auth/sign-in")
    cookies.set(PENDING_COOKIE, `${cookies.get(PENDING_COOKIE)?.slice(4)}AAAA`)
    expect((await open(CALLBACK)).location).toContain("notice=failed")
    expect(loginServer.finish).not.toHaveBeenCalled()
  })

  it("that the login server refuses says so", async () => {
    const { open, loginServer, sessionId } = setUp()
    loginServer.finish.mockResolvedValue(null)
    await open("/auth/sign-in")
    expect((await open(CALLBACK)).location).toBe(
      "/account-deletion?notice=failed",
    )
    expect(sessionId()).toBeNull()
  })

  it("says that Redis or the login server is away", async () => {
    const { open, fake, loginServer } = setUp()
    const notice = "/account-deletion?notice=unavailable"
    fake.leave()
    expect((await open("/auth/sign-in")).location).toBe(notice)
    expect(loginServer.begin).not.toHaveBeenCalled()

    fake.comeBack()
    loginServer.begin.mockRejectedValueOnce(
      new UnavailableError("login server"),
    )
    expect((await open("/auth/sign-in")).location).toBe(notice)

    await open("/auth/sign-in")
    fake.leave()
    expect((await open(CALLBACK)).location).toBe(notice)
  })
})

describe("an answer that no sign-in waits for", () => {
  beforeEach(() => {
    window.__TIMECALENDAR_ENV__ = { VITE_ACCOUNT_SIGN_IN: "on" }
  })
  afterEach(() => {
    window.__TIMECALENDAR_ENV__ = undefined
  })

  it.each(["/app?signedIn=1", "/account-deletion/en"])(
    "ends on the calendar, without a word, after a sign-in from %s and Back",
    async (from) => {
      const { open, sessionId, sessions, loginServer } = setUp()
      await open(`/auth/sign-in?to=${encodeURIComponent(from)}`)
      expect((await open(CALLBACK)).location).toBe(from)
      const id = sessionId() ?? ""
      loginServer.finish.mockClear()

      // The page of the login server is still in the history.
      expect((await open(CALLBACK)).location).toBe("/app?signedIn=1")
      expect(loginServer.finish).not.toHaveBeenCalled()
      expect(sessionId()).toBe(id)
      expect((await sessions.read(id))?.person).toBe(ALICE)
    },
  )

  // The link of the email signed in from another tab, and the student leaves the
  // page of the login server that this one still shows.
  const GAVE_UP = "/auth/callback?error=access_denied&state=the-state"

  it("shows who is signed in to a student who leaves a page already used", async () => {
    const { open, sessionId } = setUp()
    await open("/auth/sign-in?to=/app%3FsignedIn%3D1")
    await open(CALLBACK)
    const id = sessionId()
    expect((await open(GAVE_UP)).location).toBe("/app?signedIn=1")
    expect(sessionId()).toBe(id)
  })

  it.each([
    ["on", "/app?signedIn=1"],
    ["", "/account-deletion"],
  ])(
    "says nothing to a student who gave up without a session, accounts offered: '%s'",
    async (offered, page) => {
      window.__TIMECALENDAR_ENV__ = { VITE_ACCOUNT_SIGN_IN: offered }
      const { open } = setUp()
      expect((await open(GAVE_UP)).location).toBe(page)
    },
  )

  it("ends on the calendar, and says so, when it comes too late", async () => {
    const { open, wait, cookies } = setUp()
    await open("/auth/sign-in?to=/app%3FsignedIn%3D1")
    wait(HOUR)
    // The browser forgot it too.
    cookies.clear()
    expect((await open(CALLBACK)).location).toBe(
      "/app?signedIn=1&notice=failed",
    )
  })

  it("ends on the page of the deletion while it is known to come from there", async () => {
    const { open, wait } = setUp()
    await open("/auth/sign-in?to=/account-deletion/en")
    wait(HOUR)
    expect((await open(CALLBACK)).location).toBe(
      "/account-deletion/en?notice=failed",
    )
  })

  it("does not call a session one that is over, or that nobody can read", async () => {
    const { open, signIn, sessions, fake } = setUp()
    const id = await signIn()
    fake.leave()
    expect((await open(CALLBACK)).location).toBe(
      "/app?signedIn=1&notice=unavailable",
    )
    fake.comeBack()
    await sessions.end(id)
    expect((await open(CALLBACK)).location).toBe(
      "/app?signedIn=1&notice=failed",
    )
  })

  it("does not show the calendar while the website offers no account", async () => {
    window.__TIMECALENDAR_ENV__ = undefined
    const { open, signIn } = setUp()
    await signIn()
    expect((await open(CALLBACK)).location).toBe(
      "/account-deletion?notice=failed",
    )
  })
})

describe("sign-ins in two tabs", () => {
  it("lets the last one end, whatever the first one answers", async () => {
    for (const [first, page] of [
      // The student gave up in that tab: nothing failed.
      ["error=access_denied&state=first", "/app"],
      ["code=the-code&state=first", "/app?notice=failed"],
    ] as const) {
      const { open, begin, sessionId, loginServer } = setUp()
      await begin("first", "/auth/sign-in?to=/app")
      await begin("last", "/auth/sign-in?to=/app")
      expect((await open(`/auth/callback?${first}`)).location).toBe(page)
      expect(loginServer.finish).not.toHaveBeenCalled()
      expect(
        (await open("/auth/callback?code=the-code&state=last")).location,
      ).toBe("/app")
      expect(sessionId()).not.toBeNull()
    }
  })

  it("leaves the one that waits when the next one cannot begin", async () => {
    const { open, begin, fake, sessionId } = setUp()
    await begin("first")
    fake.leave()
    await open("/auth/sign-in")
    fake.comeBack()
    await open("/auth/callback?code=the-code&state=first")
    expect(sessionId()).not.toBeNull()
  })

  it("keeps none for more than an hour, whatever the browser does", async () => {
    const { open, loginServer, sessionId, wait } = setUp()
    await open("/auth/sign-in")
    wait(HOUR)
    expect((await open(CALLBACK)).location).toContain("notice=failed")
    expect(loginServer.finish).not.toHaveBeenCalled()
    expect(sessionId()).toBeNull()
  })
})

describe("the second sign-in, with Apple", () => {
  it("confirms the person of the session", async () => {
    const { open, signIn, appleLink, ...rest } = setUp()
    const { sessionId, sessions, loginServer, signedIn } = rest
    const id = await signIn()
    loginServer.finish.mockResolvedValue(signedIn(ALICE, "apple"))
    await open(appleLink())
    expect(loginServer.begin).toHaveBeenLastCalledWith({
      lang: "fr",
      provider: "apple",
    })
    expect((await open(CALLBACK)).location).toBe("/account-deletion")
    expect(sessionId()).toBe(id)
    expect((await sessions.read(id))?.apple).not.toBeNull()
  })

  it("says that Apple answered for another account", async () => {
    const { open, signIn, appleLink, ...rest } = setUp()
    const { sessionId, sessions, loginServer, signedIn } = rest
    const id = await signIn()
    loginServer.finish.mockResolvedValue(signedIn(BOB, "bob"))
    await open(appleLink())
    expect((await open(CALLBACK)).location).toBe(
      "/account-deletion?notice=otherPerson",
    )
    expect(sessionId()).toBe(id)
    expect(await sessions.read(id)).toMatchObject({
      person: ALICE,
      apple: null,
    })
  })

  it("does not start without the session of the page", async () => {
    const { open, signIn, appleLink, cookies, loginServer } = setUp()
    const changed = "/account-deletion?notice=changed"
    expect((await open("/auth/sign-in?with=apple")).location).toBe(changed)
    expect((await open(appleLink("ended"))).location).toBe(changed)

    // Alice's old tab, after Bob signed in.
    const alice = await signIn()
    await signIn(BOB, "bob")
    loginServer.begin.mockClear()
    expect((await open(appleLink(alice))).location).toBe(changed)
    expect((await open("/auth/sign-in?with=apple")).location).toBe(changed)
    expect(loginServer.begin).not.toHaveBeenCalled()
    expect(cookies.has(PENDING_APPLE_COOKIE)).toBe(false)
  })

  it.each([
    ["answers", "code=the-code", ["refresh-apple-3"]],
    ["is cancelled", "error=access_denied", []],
    ["is refused", "code=refused", []],
  ])(
    "confirms nothing when Bob signed in before Apple %s for Alice",
    async (_, answer, revoked) => {
      const { open, begin, signIn, appleLink, ...rest } = setUp()
      const { sessionId, sessions, loginServer, signedIn } = rest
      await signIn()
      await begin("apple", appleLink())
      const bob = await signIn(BOB, "bob")
      loginServer.revoke.mockClear()

      loginServer.finish.mockResolvedValue(
        answer === "code=refused" ? null : signedIn(ALICE, "apple"),
      )
      expect(
        (await open(`/auth/callback?${answer}&state=apple`)).location,
      ).toBe("/account-deletion?notice=changed")
      expect(sessionId()).toBe(bob)
      expect(await sessions.read(bob)).toMatchObject({
        person: BOB,
        apple: null,
      })
      expect(loginServer.revoke.mock.calls.flat()).toEqual(revoked)
    },
  )

  it("says that nothing was deleted when Alice returns with the state of Bob", async () => {
    const { open, begin, signIn, appleLink, cookies, sessionId } = setUp()
    await signIn()
    await begin("apple", appleLink())
    const bob = await signIn(BOB, "bob")
    const late = `/auth/callback?code=the-code&state=${BOB}-signs-in`
    expect((await open(late)).location).toBe("/account-deletion?notice=changed")
    expect(cookies.has(PENDING_APPLE_COOKIE)).toBe(false)
    expect(sessionId()).toBe(bob)
    expect((await open(late)).location).toBe("/account-deletion?notice=failed")
  })

  it("waits while another tab of the same student ends", async () => {
    const { open, begin, signIn, appleLink, sessions, sessionId } = setUp()
    await signIn()
    await begin("apple", appleLink())
    expect((await open(CALLBACK)).location).toContain("notice=failed")
    await open("/auth/callback?code=the-code&state=apple")
    expect((await sessions.read(sessionId() ?? ""))?.apple).not.toBeNull()
  })

  it("confirms nothing when Alice signed out meanwhile", async () => {
    const { open, signIn, appleLink, sessions, sessionId, fake } = setUp()
    const id = await signIn()
    await open(appleLink())
    await sessions.end(id)
    expect((await open(CALLBACK)).location).toContain("notice=changed")
    expect(sessionId()).toBe(id)
    expect(fake.keys()).toEqual([])
  })

  it("does not begin, and confirms nothing, once the page signed out", async () => {
    const { open, signIn, appleLink, cookies, sessions, ...rest } = setUp()
    const id = await signIn()
    await open(appleLink())
    cookies.delete(PERSON_COOKIE)
    rest.loginServer.finish.mockResolvedValue(rest.signedIn(ALICE, "apple"))
    expect((await open(CALLBACK)).location).toContain("notice=changed")
    expect((await sessions.read(id))?.apple).toBeNull()
    expect((await open(appleLink())).location).toContain("notice=changed")
  })
})
