import { describe, expect, it, vi } from "vitest"
import { SESSION_COOKIE, readSessionId, sessionCookies } from "./cookies.server"
import { answerWithoutLeftSession } from "./leftSession.server"
import { fingerprint } from "./sealing.server"
import { PERSON_COOKIE, writeSignedIn } from "./signedIn"
import { ALICE, BOB, sessionFixtures } from "./testing/sessionFixtures"

const setUp = async () => {
  const fixtures = sessionFixtures()
  const id = await fixtures.sessions.start(fixtures.signedIn(), true, null)
  const send = async (
    cookies: string[],
    answer = new Response("page"),
    mode = "navigate",
  ) => {
    const request = new Request("https://site.example.test/app", {
      headers: {
        cookie: cookies.map((it) => it.split("; ")[0]).join("; "),
        "sec-fetch-mode": mode,
      },
    })
    const getServices = vi.fn(() => fixtures.services)
    const response = await answerWithoutLeftSession(request, getServices, () =>
      Promise.resolve(answer),
    )
    return {
      id: readSessionId(request),
      cookies: response.headers.getSetCookie(),
      isAsked: getServices.mock.calls.length > 0,
    }
  }
  return { ...fixtures, id, send }
}

describe("a session that arrives without the cookie that the page reads", () => {
  it("ends, and both cookies go away", async () => {
    const { id, send, sessions, loginServer } = await setUp()
    const answer = await send([`${SESSION_COOKIE}=${id}`])
    expect(answer.id).toBeNull()
    expect(await sessions.read(id)).toBeNull()
    expect(loginServer.revoke).toHaveBeenCalledWith("refresh-alice-1")
    for (const name of [SESSION_COOKIE, PERSON_COOKIE])
      expect(answer.cookies).toContainEqual(
        expect.stringMatching(new RegExp(`^${name}=; .*Max-Age=0$`)),
      )
  })

  it.each(["cors", "same-origin", "no-cors"])(
    "ends too for a request of a page, whose answer can come after the next sign-in: %s",
    async (mode) => {
      const { id, send, sessions } = await setUp()
      const answer = await send(
        [`${SESSION_COOKIE}=${id}`],
        new Response("data"),
        mode,
      )
      expect(answer).toMatchObject({ id: null, cookies: [] })
      expect(await sessions.read(id)).toBeNull()
      // The page that loads next takes them away, though nothing is left to end.
      const { cookies } = await send([`${SESSION_COOKIE}=${id}`])
      expect(cookies).toHaveLength(2)
    },
  )

  it("ends too when the other cookie is of another sign-in", async () => {
    const { id, send, sessions } = await setUp()
    const other = { person: ALICE, signIn: fingerprint("other"), isLong: true }
    const { id: read } = await send([
      `${SESSION_COOKIE}=${id}`,
      `${PERSON_COOKIE}=${writeSignedIn(other)}`,
    ])
    expect(read).toBeNull()
    expect(await sessions.read(id)).toBeNull()
  })

  it("opens nothing while Redis is away, and ends at the next request", async () => {
    const { id, send, sessions, fake } = await setUp()
    fake.leave()
    expect(await send([`${SESSION_COOKIE}=${id}`])).toMatchObject({
      id: null,
      cookies: [],
    })
    fake.comeBack()
    await send([`${SESSION_COOKIE}=${id}`])
    expect(await sessions.read(id)).toBeNull()
  })

  it("never takes away the cookies of who signs in with the same request", async () => {
    const { id, send, sessions, signedIn } = await setUp()
    const next = await sessions.start(signedIn(BOB, "bob"), false, null)
    const lines = sessionCookies(next, BOB, false)
    const signIn = new Response(null, { status: 303 })
    for (const line of lines) signIn.headers.append("Set-Cookie", line)
    expect((await send([`${SESSION_COOKIE}=${id}`], signIn)).cookies).toEqual(
      lines,
    )
    expect(await sessions.read(id)).toBeNull()
    expect(await sessions.read(next)).not.toBeNull()
  })
})

describe("every other request", () => {
  it("keeps its session, and costs nothing", async () => {
    const { id, send, sessions } = await setUp()
    const answers = await Promise.all(
      Array.from({ length: 5 }, () => send(sessionCookies(id, ALICE, true))),
    )
    for (const answer of answers)
      expect(answer).toEqual({ id, cookies: [], isAsked: false })
    expect(await sessions.read(id)).not.toBeNull()
    expect(await send([])).toEqual({ id: null, cookies: [], isAsked: false })
  })
})
