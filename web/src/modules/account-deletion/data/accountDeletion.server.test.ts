import { http, HttpResponse } from "msw"
import { describe, expect, it } from "vitest"
import { ERROR_STATUS, type ErrorCode } from "@timecalendar/client-core/sync"
import {
  ALICE,
  BOB,
  sessionFixtures,
} from "@/lib/session/testing/sessionFixtures"
import { UnavailableError } from "@/lib/session/unavailable"
import { server } from "@/test/msw"
import { fingerprint } from "@/lib/session/sealing.server"
import {
  cancelDeletion,
  deleteAccount,
  readDeletionState,
  signOut,
} from "./accountDeletion.server"

const ACCOUNT = "0d521f3a-6f0e-4c1c-9d0a-3a7c1f0f8a11"
const URL = "*/v1/account"

const errorAnswer = (code: ErrorCode) =>
  HttpResponse.json({ code }, { status: ERROR_STATUS[code] })

/** What our API answers when it cannot ask the login server: no code. */
const loginServerDown = () =>
  HttpResponse.json(
    { statusCode: 503, message: "The login server does not answer" },
    { status: 503 },
  )

/** An account at the server, behind the contract of the account routes. */
const accountRoutes = () => {
  const calls: { method: string; token: string | null; body?: unknown }[] = []
  let status: "none" | "open" | "closed" = "open"
  server.use(
    http.get(URL, ({ request }) => {
      calls.push({
        method: "GET",
        token: request.headers.get("authorization"),
      })
      return HttpResponse.json({
        person: ALICE,
        status,
        account:
          status === "open"
            ? { id: ACCOUNT, createdAt: "2027-01-01T00:00:00.000Z" }
            : null,
      })
    }),
    http.delete(URL, async ({ request }) => {
      calls.push({
        method: "DELETE",
        token: request.headers.get("authorization"),
        body: await request.json(),
      })
      status = "closed"
      return HttpResponse.json({ apple: "skipped" })
    }),
  )
  return {
    calls,
    set: (next: typeof status) => {
      status = next
    },
  }
}

const setUp = async () => {
  const fixtures = sessionFixtures()
  const id = await fixtures.sessions.start(fixtures.signedIn(), false, null)
  return { ...fixtures, id }
}

const request = { person: ALICE, account: ACCOUNT, withApple: false }

describe("the state of the page", () => {
  it("shows the account of the session, and gives the token to our API only", async () => {
    const { sessions, id } = await setUp()
    const { calls } = accountRoutes()
    const state = await readDeletionState(sessions, id)
    expect(state).toEqual({
      status: "signedIn",
      person: ALICE,
      address: null,
      session: fingerprint(id),
      account: { status: "open", id: ACCOUNT },
      isAppleConfirmed: false,
    })
    expect(calls).toEqual([{ method: "GET", token: "Bearer access-alice-1" }])
    expect(JSON.stringify(state)).not.toMatch(/access-|refresh-/)
  })

  it.each([
    [
      "the address of the token",
      { email: "alice@example.test" },
      "alice@example.test",
    ],
    ["none when the token has none", { sub: "alice" }, null],
    ["none when it is not a text", { email: 12 }, null],
  ])("gives %s", async (_, claims, address) => {
    const { sessions, signedIn } = await setUp()
    accountRoutes()
    const payload = Buffer.from(JSON.stringify(claims)).toString("base64url")
    const alice = signedIn()
    const id = await sessions.start(
      { ...alice, tokens: { ...alice.tokens, access: `e30.${payload}.sign` } },
      false,
      null,
    )
    expect(await readDeletionState(sessions, id)).toMatchObject({ address })
  })

  it("is signed out without a session", async () => {
    const { sessions } = await setUp()
    expect(await readDeletionState(sessions, null)).toEqual({
      status: "signedOut",
    })
    expect(await readDeletionState(sessions, "ended")).toEqual({
      status: "signedOut",
    })
  })

  it.each([
    ["NOT_OFFERED", "notOffered"],
    ["ACCOUNT_NOT_STARTED", "none"],
    ["ACCOUNT_DELETED", "closed"],
    ["SYNC_PAUSED", "unreadable"],
    ["TOO_MANY_REQUESTS", "unreadable"],
  ] as const)("reads %s as %s", async (code, expected) => {
    const { sessions, id } = await setUp()
    server.use(http.get(URL, () => errorAnswer(code)))
    expect(await readDeletionState(sessions, id)).toMatchObject({
      status: "signedIn",
      account: { status: expected },
    })
  })

  it.each([
    [
      "an error of something in between",
      () => new HttpResponse("<html>", { status: 502 }),
    ],
    ["no answer", () => HttpResponse.error()],
    ["a 503 without a code, the login server is down", loginServerDown],
    [
      "an open account without its id",
      () => HttpResponse.json({ person: ALICE, status: "open", account: null }),
    ],
    ["a status that nobody knows", () => HttpResponse.json({ status: "new" })],
    ["a page of a proxy", () => HttpResponse.html("<html>")],
    ["an answer of nothing", () => HttpResponse.json(null)],
  ])("does not guess after %s, and keeps the session", async (_, answer) => {
    const { sessions, loginServer, id } = await setUp()
    server.use(http.get(URL, answer))
    expect(await readDeletionState(sessions, id)).toMatchObject({
      status: "signedIn",
      account: { status: "unreadable" },
    })
    expect(await sessions.read(id)).not.toBeNull()
    expect(loginServer.refresh).not.toHaveBeenCalled()
  })

  it("renews a refused token once, then the student signs in again", async () => {
    const { sessions, loginServer, id } = await setUp()
    const tokens: (string | null)[] = []
    server.use(
      http.get(URL, ({ request: { headers } }) => {
        tokens.push(headers.get("authorization"))
        return errorAnswer("UNAUTHENTICATED")
      }),
    )
    expect(await readDeletionState(sessions, id)).toMatchObject({
      account: { status: "unreadable" },
    })
    expect(tokens).toEqual(["Bearer access-alice-1", "Bearer access-alice-2"])

    loginServer.refresh.mockResolvedValue(null)
    expect(await readDeletionState(sessions, id)).toEqual({
      status: "signedOut",
    })
  })

  it("is unavailable while Redis is away", async () => {
    const { sessions, id, fake } = await setUp()
    fake.leave()
    expect(await readDeletionState(sessions, id)).toEqual({
      status: "unavailable",
    })
  })
})

describe("a deletion", () => {
  it("deletes the account, then ends the session", async () => {
    const { sessions, loginServer, id } = await setUp()
    const { calls } = accountRoutes()
    expect(await deleteAccount(sessions, id, request)).toEqual({
      status: "deleted",
      apple: "skipped",
    })
    expect(calls).toEqual([
      {
        method: "DELETE",
        token: "Bearer access-alice-1",
        body: { account: ACCOUNT, appleConfirmation: null },
      },
    ])
    expect(await sessions.read(id)).toBeNull()
    expect(loginServer.revoke).toHaveBeenCalledWith("refresh-alice-1")
  })

  it("asks nothing for a page that shows somebody else", async () => {
    const { sessions, id } = await setUp()
    const { calls } = accountRoutes()
    for (const [session, person] of [
      [id, BOB],
      ["ended", ALICE],
      [null, ALICE],
    ] as const)
      expect(
        await deleteAccount(sessions, session, { ...request, person }),
      ).toEqual({ status: "changed" })
    expect(calls).toEqual([])
  })

  it.each([
    ["NOT_OFFERED", "notOffered"],
    ["OTHER_PERSON", "otherPerson"],
    ["OTHER_ACCOUNT", "changed"],
    ["ACCOUNT_NOT_STARTED", "changed"],
    ["TOO_MANY_REQUESTS", "failed"],
    ["INVALID_REQUEST", "failed"],
  ] as const)(
    "never says that it is done after %s, and asks nothing more",
    async (code, expected) => {
      const { sessions, id } = await setUp()
      const { calls } = accountRoutes()
      server.use(http.delete(URL, () => errorAnswer(code)))
      expect(await deleteAccount(sessions, id, request)).toEqual({
        status: expected,
      })
      expect(await sessions.read(id)).not.toBeNull()
      expect(calls).toEqual([])
    },
  )

  it("does not know, and keeps the session, while our API cannot ask the login server", async () => {
    const { sessions, id } = await setUp()
    server.use(
      http.delete(URL, loginServerDown),
      http.get(URL, loginServerDown),
    )
    expect(await deleteAccount(sessions, id, request)).toEqual({
      status: "unknown",
    })
    expect(await sessions.read(id)).not.toBeNull()
  })

  it.each([
    ["closed", { status: "deleted", apple: "failed" }],
    ["open", { status: "failed" }],
    ["none", { status: "unknown" }],
  ] as const)(
    "without an answer, reads the account again: %s",
    async (after, expected) => {
      const { sessions, id } = await setUp()
      const account = accountRoutes()
      server.use(
        http.delete(URL, () => {
          account.set(after)
          return HttpResponse.error()
        }),
      )
      expect(await deleteAccount(sessions, id, request)).toEqual(expected)
    },
  )

  it("fails, with nothing asked, while the login server or Redis is away", async () => {
    const { sessions, loginServer, id, fake, wait } = await setUp()
    const { calls } = accountRoutes()
    wait(300_000)
    loginServer.refresh.mockRejectedValue(new UnavailableError("login server"))
    expect(await deleteAccount(sessions, id, request)).toEqual({
      status: "failed",
    })
    fake.leave()
    expect(await deleteAccount(sessions, id, request)).toEqual({
      status: "failed",
    })
    expect(calls).toEqual([])
  })
})

describe("the answer of a deletion", () => {
  it.each([
    ["a page of a proxy", () => HttpResponse.html("<html>")],
    ["nothing", () => new HttpResponse(null, { status: 204 })],
    ["null", () => HttpResponse.json(null)],
    ["a word that nobody knows", () => HttpResponse.json({ apple: "later" })],
  ])("is not believed when the answer is %s", async (_, answer) => {
    const { sessions, id } = await setUp()
    accountRoutes()
    server.use(http.delete(URL, answer))
    expect(await deleteAccount(sessions, id, request)).toEqual({
      status: "failed",
    })
    server.use(http.get(URL, answer))
    expect(await deleteAccount(sessions, id, request)).toEqual({
      status: "unknown",
    })
    expect(await sessions.read(id)).not.toBeNull()
  })

  it.each(["withdrawn", "failed", "skipped"] as const)(
    "says what happened at Apple: %s",
    async (apple) => {
      const { sessions, id } = await setUp()
      server.use(http.delete(URL, () => HttpResponse.json({ apple })))
      expect(await deleteAccount(sessions, id, request)).toEqual({
        status: "deleted",
        apple,
      })
    },
  )
})

describe("the confirmation of Apple", () => {
  it("gives the confirmation of Apple", async () => {
    const { sessions, signedIn, id } = await setUp()
    const { calls } = accountRoutes()
    await sessions.confirmWithApple(id, {
      ...signedIn(ALICE, "apple"),
      tokens: {
        access: "access-apple",
        accessUntil: Date.now() + 300_000,
        refresh: "refresh-apple",
      },
    })
    await deleteAccount(sessions, id, { ...request, withApple: true })
    expect(calls[0]?.body).toEqual({
      account: ACCOUNT,
      appleConfirmation: "access-apple",
    })
  })

  it.each([
    ["after a refusal", () => errorAnswer("TOO_MANY_REQUESTS")],
    ["after a lost answer", () => HttpResponse.error()],
    ["while the login server is away", null],
  ])("keeps no token of Apple %s", async (_, answer) => {
    const { sessions, loginServer, signedIn, id, wait } = await setUp()
    accountRoutes()
    await sessions.confirmWithApple(id, signedIn(ALICE, "apple"))
    if (answer) server.use(http.delete(URL, answer))
    else {
      wait(300_000)
      loginServer.refresh.mockRejectedValue(
        new UnavailableError("login server"),
      )
    }
    expect(
      await deleteAccount(sessions, id, { ...request, withApple: true }),
    ).toEqual({ status: "failed" })
    expect(await sessions.read(id)).toMatchObject({ apple: null })
    expect(loginServer.revoke).toHaveBeenCalledExactlyOnceWith(
      "refresh-apple-2",
    )
  })

  it("that the student cancels keeps no token of Apple, and no other tab does it", async () => {
    const { sessions, signedIn, id, fake } = await setUp()
    await sessions.confirmWithApple(id, signedIn(ALICE, "apple"))
    await cancelDeletion(sessions, id, BOB)
    expect((await sessions.read(id))?.apple).not.toBeNull()
    fake.leave()
    await cancelDeletion(sessions, id, ALICE)
    fake.comeBack()
    await cancelDeletion(sessions, id, ALICE)
    expect(await sessions.read(id)).toMatchObject({
      person: ALICE,
      apple: null,
    })
  })
})

describe("a sign-out", () => {
  it("ends the session of the person of the page, and no other", async () => {
    const { sessions, id, fake } = await setUp()
    expect(await signOut(sessions, id, BOB)).toBe("changed")
    expect(await sessions.read(id)).not.toBeNull()
    fake.leave()
    expect(await signOut(sessions, id, ALICE)).toBe("unavailable")
    fake.comeBack()
    expect(await signOut(sessions, id, ALICE)).toBe("signedOut")
    expect(await sessions.read(id)).toBeNull()
    expect(await signOut(sessions, null, ALICE)).toBe("signedOut")
  })
})
