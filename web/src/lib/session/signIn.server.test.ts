import { describe, expect, it } from "vitest"
import { PENDING_COOKIE, SESSION_COOKIE } from "./cookies.server"
import { beginSignIn, finishSignIn } from "./signIn.server"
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
  return { ...fixtures, cookies, open, sessionId }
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
      withApple: false,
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
      ["/auth/sign-in?to=/account-deletion&stay=1", "same-origin"],
      ["/auth/sign-in?to=/account-deletion/en&stay=1", "same-origin"],
    ] as const) {
      const short = setUp()
      await short.open(path, { "sec-fetch-site": site })
      await short.open(CALLBACK)
      short.wait(12 * HOUR)
      expect(await short.sessions.read(short.sessionId() ?? "")).toBeNull()
    }
  })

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
    const { open, sessionId, sessions } = setUp()
    await open("/auth/sign-in")
    await open(CALLBACK)
    await open("/auth/sign-in?with=apple")
    await open("/auth/callback?error=access_denied&state=the-state")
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

describe("the second sign-in, with Apple", () => {
  it("confirms the person of the session", async () => {
    const { open, sessionId, sessions, loginServer, signedIn } = setUp()
    await open("/auth/sign-in")
    await open(CALLBACK)
    const id = sessionId()
    loginServer.finish.mockResolvedValue(signedIn(ALICE, "apple"))
    await open("/auth/sign-in?with=apple")
    expect(loginServer.begin).toHaveBeenLastCalledWith({
      lang: "fr",
      withApple: true,
    })
    expect((await open(CALLBACK)).location).toBe("/account-deletion")
    expect(sessionId()).toBe(id)
    expect((await sessions.read(id ?? ""))?.apple).not.toBeNull()
  })

  it("never signs in somebody else, nor anybody without a session", async () => {
    const { open, sessionId, sessions, loginServer, signedIn } = setUp()
    loginServer.finish.mockResolvedValue(signedIn(BOB, "bob"))
    await open("/auth/sign-in?with=apple")
    expect((await open(CALLBACK)).location).toContain("notice=failed")
    expect(sessionId()).toBeNull()

    loginServer.finish.mockResolvedValue(signedIn())
    await open("/auth/sign-in")
    await open(CALLBACK)
    loginServer.finish.mockResolvedValue(signedIn(BOB, "bob"))
    await open("/auth/sign-in?with=apple")
    expect((await open(CALLBACK)).location).toContain("notice=otherPerson")
    expect((await sessions.read(sessionId() ?? ""))?.person).toBe(ALICE)
  })
})
