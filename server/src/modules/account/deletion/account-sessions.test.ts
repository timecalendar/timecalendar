import { setAccountSwitches } from "test-utils/account/account-switches"
import { DeletionApp } from "test-utils/account/deletion-app"

describe("POST /v1/account/sign-out-others", () => {
  const test = new DeletionApp()
  const { outside } = test
  let alice: string
  let account: string

  beforeAll(() => test.start())
  afterAll(() => test.stop())
  beforeEach(async () => {
    test.reset()
    await setAccountSwitches()
    alice = outside.addLogin({
      sessions: [
        { id: "phone-1", client: "mobile" },
        { id: "phone-2", client: "mobile" },
        { id: "browser", client: "web" },
      ],
    }).id
    account = await test.addAccount(alice)
  })
  afterEach(() => jest.restoreAllMocks())

  const signOutOthers = (sessionId = "phone-1", subject = alice) =>
    test.send(
      "post",
      "/v1/account/sign-out-others",
      subject,
      { account },
      sessionId,
    )
  const sessions = (subject = alice) =>
    outside.logins.get(subject)?.sessions.map(({ id }) => id)

  it("ends the other sessions and keeps the one of the request", async () => {
    const bob = outside.addLogin({
      sessions: [{ id: "phone-3", client: "mobile" }],
    }).id

    const answer = await signOutOthers()

    expect(answer.status).toBe(200)
    expect(answer.body).toEqual({ currentSessionKept: true })
    expect(sessions()).toEqual(["phone-1"])
    expect(sessions(bob)).toEqual(["phone-3"])
    // Again: nothing is left to end.
    expect((await signOutOthers()).status).toBe(200)
  })

  it("works while sync is paused", async () => {
    await test.db.query(`UPDATE "feature_flag" SET "enabled" = false`)
    expect((await signOutOthers("browser")).status).toBe(200)
    expect(sessions()).toEqual(["browser"])
  })

  it("ends nothing when the token names no session", async () => {
    const answer = await signOutOthers("")
    expect(answer.status).toBe(503)
    expect(sessions()).toHaveLength(3)
  })

  it("asks to try again when the login server fails", async () => {
    outside.down.add("login")
    const answer = await signOutOthers()
    expect(answer.status).toBe(503)
    expect(JSON.stringify(answer.body)).not.toContain(alice)

    outside.down.clear()
    expect((await signOutOthers()).status).toBe(200)
    expect(sessions()).toEqual(["phone-1"])
  })

  it("does not say that it is done when one session stays", async () => {
    const real = globalThis.fetch
    jest
      .spyOn(globalThis, "fetch")
      .mockImplementation((url, init) =>
        init?.method === "DELETE" && (url as string).includes("phone-2")
          ? Promise.resolve(new Response("", { status: 500 }))
          : real(url, init),
      )
    expect((await signOutOthers()).status).toBe(503)
    // The one after it ended.
    expect(sessions()).toEqual(["phone-1", "phone-2"])
  })

  it("says that the session ended when the login is gone", async () => {
    outside.logins.clear()
    const answer = await signOutOthers()
    expect(answer.status).toBe(401)
    expect(answer.body.code).toBe("UNAUTHENTICATED")
  })
})

describe("POST /v1/account/sign-out-others without a login server", () => {
  const test = new DeletionApp()
  beforeAll(() => test.start({ loginAdmin: null }))
  afterAll(() => test.stop())

  it("is not offered", async () => {
    const account = await test.addAccount("alice")
    const answer = await test.send(
      "post",
      "/v1/account/sign-out-others",
      "alice",
      { account },
    )
    expect(answer.status).toBe(503)
    expect(answer.body.code).toBe("NOT_OFFERED")
  })
})
