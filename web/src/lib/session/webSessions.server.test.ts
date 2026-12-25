import { describe, expect, it } from "vitest"
import {
  ALICE,
  BOB,
  DAY,
  HOUR,
  sessionFixtures,
} from "./testing/sessionFixtures"
import { UnavailableError } from "./unavailable"
import { appleConfirmation } from "./webSessions.server"

const MINUTE = 60_000

describe("the access token of a session", () => {
  it("is kept while it lasts, then renewed", async () => {
    const { sessions, loginServer, signedIn, wait } = sessionFixtures()
    const id = await sessions.start(signedIn(), false, null)
    expect(await sessions.accessToken(id)).toBe("access-alice-1")
    expect(loginServer.refresh).not.toHaveBeenCalled()

    wait(5 * MINUTE)
    expect(await sessions.accessToken(id)).toBe("access-alice-2")
    expect(loginServer.refresh).toHaveBeenCalledExactlyOnceWith(
      "refresh-alice-1",
    )
    expect(await sessions.accessToken(id)).toBe("access-alice-2")
    expect(loginServer.refresh).toHaveBeenCalledOnce()
  })

  it("is renewed once for requests that arrive together", async () => {
    const { sessions, loginServer, signedIn, newTokens, wait } =
      sessionFixtures()
    const id = await sessions.start(signedIn(), false, null)
    wait(5 * MINUTE)
    loginServer.refresh.mockImplementation(async () => {
      await new Promise((resolve) => setTimeout(resolve, 60))
      return newTokens()
    })
    const tokens = await Promise.all(
      Array.from({ length: 5 }, () => sessions.accessToken(id)),
    )
    expect(new Set(tokens)).toEqual(new Set(["access-alice-2"]))
    expect(loginServer.refresh).toHaveBeenCalledOnce()
  })

  it("is renewed once when our API refused it to several requests", async () => {
    const { sessions, loginServer, signedIn } = sessionFixtures()
    const id = await sessions.start(signedIn(), false, null)
    const refused = "access-alice-1"
    expect(
      await Promise.all([
        sessions.accessToken(id, refused),
        sessions.accessToken(id, refused),
      ]),
    ).toEqual(["access-alice-2", "access-alice-2"])
    expect(loginServer.refresh).toHaveBeenCalledOnce()
  })

  it("ends the session when the login server ended it", async () => {
    const { sessions, loginServer, signedIn, wait } = sessionFixtures()
    const id = await sessions.start(signedIn(), false, null)
    wait(5 * MINUTE)
    loginServer.refresh.mockResolvedValue(null)
    expect(await sessions.accessToken(id)).toBeNull()
    expect(await sessions.read(id)).toBeNull()
  })

  it("keeps the session when the login server does not answer", async () => {
    const { sessions, loginServer, signedIn, wait } = sessionFixtures()
    const id = await sessions.start(signedIn(), false, null)
    wait(5 * MINUTE)
    loginServer.refresh.mockRejectedValueOnce(
      new UnavailableError("login server"),
    )
    await expect(sessions.accessToken(id)).rejects.toThrow(UnavailableError)
    expect(await sessions.accessToken(id)).toBe("access-alice-2")
  })

  it("prolongs a long session, and never a short one", async () => {
    const { sessions, signedIn, wait } = sessionFixtures()
    const short = await sessions.start(signedIn(), false, null)
    const long = await sessions.start(signedIn(), true, null)
    wait(11 * HOUR)
    expect(await sessions.accessToken(short)).not.toBeNull()
    wait(HOUR)
    expect(await sessions.accessToken(short)).toBeNull()

    wait(29 * DAY)
    expect(await sessions.accessToken(long)).not.toBeNull()
    wait(29 * DAY)
    expect(await sessions.accessToken(long)).not.toBeNull()
    wait(30 * DAY)
    expect(await sessions.accessToken(long)).toBeNull()
  })
})

describe("the start and the end of a session", () => {
  it("ends the session that this browser had before", async () => {
    const { sessions, loginServer, signedIn } = sessionFixtures()
    const alice = await sessions.start(signedIn(), false, null)
    const bob = await sessions.start(signedIn(BOB, "bob"), false, alice)
    expect(await sessions.read(alice)).toBeNull()
    expect((await sessions.read(bob))?.person).toBe(BOB)
    expect(loginServer.revoke).toHaveBeenCalledExactlyOnceWith(
      "refresh-alice-1",
    )
  })

  it("leaves no sign-in behind when it cannot be saved", async () => {
    const { sessions, loginServer, signedIn, fake } = sessionFixtures()
    fake.leave()
    await expect(sessions.start(signedIn(), false, null)).rejects.toThrow(
      UnavailableError,
    )
    expect(loginServer.revoke).toHaveBeenCalledWith("refresh-alice-1")
  })

  it("ends here and at the login server, even if that one does not answer", async () => {
    const { sessions, loginServer, signedIn } = sessionFixtures()
    const id = await sessions.start(signedIn(), false, null)
    loginServer.revoke.mockRejectedValue(new UnavailableError("login server"))
    expect(await sessions.end(id, ALICE)).toBe(true)
    expect(await sessions.read(id)).toBeNull()
    expect(loginServer.revoke).toHaveBeenCalledWith("refresh-alice-1")
    expect(await sessions.end(id, ALICE)).toBe(true)
  })

  it("does not end the session of the next student", async () => {
    const { sessions, loginServer, signedIn } = sessionFixtures()
    const id = await sessions.start(signedIn(BOB, "bob"), false, null)
    expect(await sessions.end(id, ALICE)).toBe(false)
    expect(await sessions.read(id)).not.toBeNull()
    expect(loginServer.revoke).not.toHaveBeenCalled()
  })
})

describe("the confirmation with Apple", () => {
  it("is kept beside the session, and lasts as long as its token", async () => {
    const { sessions, signedIn, now, wait } = sessionFixtures()
    const id = await sessions.start(signedIn(), false, null)
    expect(await sessions.confirmWithApple(id, signedIn(ALICE, "apple"))).toBe(
      "confirmed",
    )
    const session = await sessions.read(id)
    if (!session) throw new Error("The session is gone")
    expect(session.tokens.access).toBe("access-alice-1")
    expect(appleConfirmation(session, now())).toBe("access-apple-2")
    wait(5 * MINUTE)
    expect(appleConfirmation(session, now())).toBeNull()
  })

  it("is refused for somebody else, and that sign-in ends", async () => {
    const { sessions, loginServer, signedIn } = sessionFixtures()
    const id = await sessions.start(signedIn(), false, null)
    expect(await sessions.confirmWithApple(id, signedIn(BOB, "bob"))).toBe(
      "otherPerson",
    )
    expect((await sessions.read(id))?.apple).toBeNull()
    expect(loginServer.revoke).toHaveBeenCalledExactlyOnceWith("refresh-bob-2")
  })

  it("leaves no token behind once it is used or cancelled", async () => {
    const { sessions, loginServer, signedIn } = sessionFixtures()
    const id = await sessions.start(signedIn(), false, null)
    await sessions.confirmWithApple(id, signedIn(ALICE, "apple"))
    await sessions.forgetApple(id)
    expect(await sessions.read(id)).toMatchObject({
      tokens: { access: "access-alice-1" },
      apple: null,
    })
    expect(loginServer.revoke).toHaveBeenCalledExactlyOnceWith(
      "refresh-apple-2",
    )
  })

  it("is not copied by a renewal once it is over", async () => {
    const { sessions, loginServer, signedIn, wait } = sessionFixtures()
    const id = await sessions.start(signedIn(), false, null)
    wait(4 * MINUTE)
    await sessions.confirmWithApple(id, signedIn(ALICE, "apple"))
    wait(MINUTE)
    await sessions.accessToken(id)
    expect((await sessions.read(id))?.apple).not.toBeNull()
    expect(loginServer.revoke).not.toHaveBeenCalled()
    wait(5 * MINUTE)
    await sessions.accessToken(id)
    expect((await sessions.read(id))?.apple).toBeNull()
    expect(loginServer.revoke).toHaveBeenCalledExactlyOnceWith(
      "refresh-apple-2",
    )
  })

  it("signs nobody in", async () => {
    const { sessions, loginServer, signedIn, fake } = sessionFixtures()
    expect(await sessions.confirmWithApple(null, signedIn())).toBe("changed")
    expect(await sessions.confirmWithApple("ended", signedIn())).toBe("changed")
    expect(loginServer.revoke).toHaveBeenCalledTimes(2)
    expect(fake.keys()).toEqual([])
  })
})
