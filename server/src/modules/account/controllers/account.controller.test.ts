import { NestExpressApplication } from "@nestjs/platform-express"
import { AccountModule } from "modules/account/account.module"
import { lockLogin } from "modules/account/login-lock"
import { getPerson } from "modules/account/person"
import request from "supertest"
import { setAccountSwitches } from "test-utils/account/account-switches"
import { noRateLimit } from "test-utils/account/no-rate-limit"
import { TestAccountTokens } from "test-utils/account/test-account-tokens"
import createTestApp from "test-utils/create-test-app"
import { DataSource } from "typeorm"

const issuer = TestAccountTokens.ISSUER
const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/

describe("/v1/account", () => {
  const tokens = new TestAccountTokens()
  const alice = getPerson({ issuer, subject: "alice" })
  const bob = getPerson({ issuer, subject: "bob" })
  let app: NestExpressApplication
  let db: DataSource

  beforeAll(async () => {
    app = await createTestApp(
      { imports: [AccountModule] },
      { overrides: [tokens.override, noRateLimit] },
    )
    db = app.get(DataSource)
  })
  beforeEach(() => setAccountSwitches())

  const read = (subject = "alice") =>
    request(app.getHttpServer())
      .get("/v1/account")
      .set("Authorization", tokens.header({ subject }))
  const start = (person: unknown = alice, subject = "alice") =>
    request(app.getHttpServer())
      .post("/v1/account")
      .set("Authorization", tokens.header({ subject }))
      .send({ person })
  const rows = () => db.query(`SELECT * FROM "account"`)
  const close = (subject = "alice") =>
    db.query(
      `INSERT INTO "closed_account" ("id", "issuer", "subject")
       VALUES (uuid_generate_v4(), $1, $2)`,
      [issuer, subject],
    )
  const changeRow = (change: string) =>
    db.query(`UPDATE "account" SET ${change}`)

  it("names a person as client-core does", () => {
    // `client-core/test/sync/configuration/configuration.test.ts` has the same.
    expect(alice).toBe("93d4672d30ea6cf8574828e307331124")
    expect(alice).not.toBe(bob)
  })

  it("does not start an account by reading", async () => {
    const { body, headers } = await read().expect(200)
    expect(body).toEqual({ status: "none", account: null, person: alice })
    expect(headers["cache-control"]).toBe("no-store")
    expect(await rows()).toEqual([])
  })

  it("starts an account, with a random id", async () => {
    const { body } = await start().expect(200)
    expect(body).toEqual({
      status: "open",
      account: {
        id: expect.stringMatching(UUID),
        createdAt: expect.stringMatching(/^\d{4}-\d\d-\d\dT.*Z$/),
      },
      person: alice,
    })
    expect(await rows()).toEqual([
      expect.objectContaining({
        id: body.account.id,
        issuer,
        subject: "alice",
      }),
    ])
    expect((await read().expect(200)).body).toEqual(body)
  })

  it("gives the same account when repeated", async () => {
    const first = await start().expect(200)
    const second = await start().expect(200)
    expect(second.body).toEqual(first.body)
    expect(await rows()).toHaveLength(1)
  })

  it("gives one account to ten calls at once", async () => {
    const answers = await Promise.all(
      Array.from({ length: 10 }, () => start().expect(200)),
    )
    expect(new Set(answers.map(({ body }) => body.account.id)).size).toBe(1)
    expect(await rows()).toHaveLength(1)
  })

  it("keeps two people apart", async () => {
    const first = await start().expect(200)
    const second = await start(bob, "bob").expect(200)
    expect(second.body.account.id).not.toBe(first.body.account.id)
  })

  it("keeps the same subject of two login servers apart", async () => {
    await start().expect(200)
    await db.query(`UPDATE "account" SET "issuer" = 'https://other.test'`)
    expect((await read().expect(200)).body.status).toBe("none")
  })

  it.each([
    ["absent", undefined],
    ["null", null],
    ["a number", 12],
    ["too short", "abc"],
    ["in capitals", "A".repeat(32)],
  ])("refuses a person that is %s", async (_name, person) => {
    const { body } = await request(app.getHttpServer())
      .post("/v1/account")
      .set("Authorization", tokens.header({ subject: "alice" }))
      .send(person === undefined ? {} : { person })
      .expect(400)
    expect(body.code).toBe("INVALID_REQUEST")
    expect(await rows()).toEqual([])
  })

  it("refuses to start the account of another person", async () => {
    const { body } = await start(bob).expect(409)
    expect(body.code).toBe("OTHER_ACCOUNT")
    expect(await rows()).toEqual([])
  })

  it("says that the person is another one before it says deleted", async () => {
    await close()
    expect((await start(bob).expect(409)).body.code).toBe("OTHER_ACCOUNT")
    expect((await start().expect(410)).body.code).toBe("ACCOUNT_DELETED")
    expect((await read().expect(200)).body).toEqual({
      status: "closed",
      account: null,
      person: alice,
    })
    expect(await rows()).toEqual([])
  })

  it("waits for a deletion that has begun, before any account exists", async () => {
    const deletion = db.createQueryRunner()
    await deletion.startTransaction()
    await lockLogin(deletion.manager, { issuer, subject: "alice" })

    let isAnswered = false
    const started = start().then((answer) => {
      isAnswered = true
      return answer
    })
    // Somebody else does not wait.
    await start(bob, "bob").expect(200)
    expect(isAnswered).toBe(false)

    await deletion.query(
      `INSERT INTO "closed_account" ("id", "issuer", "subject")
       VALUES (uuid_generate_v4(), $1, 'alice')`,
      [issuer],
    )
    await deletion.commitTransaction()
    await deletion.release()

    expect((await started).body.code).toBe("ACCOUNT_DELETED")
    expect(await rows()).toHaveLength(1)
  })

  it("looks again after inserting, and takes the new row back", async () => {
    await db.query(
      `CREATE FUNCTION close_at_once() RETURNS trigger LANGUAGE plpgsql AS $$
       BEGIN
         INSERT INTO "closed_account" ("id", "issuer", "subject")
         VALUES (NEW."id", NEW."issuer", NEW."subject");
         RETURN NEW;
       END $$`,
    )
    await db.query(
      `CREATE TRIGGER close_at_once AFTER INSERT ON "account"
       FOR EACH ROW EXECUTE FUNCTION close_at_once()`,
    )
    try {
      expect((await start().expect(410)).body.code).toBe("ACCOUNT_DELETED")
      expect(await rows()).toEqual([])
    } finally {
      await db.query(`DROP FUNCTION close_at_once() CASCADE`)
    }
  })

  describe("the date of last use", () => {
    const age = async () => {
      const [{ hours }] = await db.query(
        `SELECT round(extract(epoch FROM now() - "lastUsedAt") / 3600)::int
         AS "hours" FROM "account"`,
      )
      return hours
    }

    it.each([
      ["a read", () => read()],
      ["a repeated start", () => start()],
    ])("moves with %s, once a day at most", async (_name, call) => {
      await start().expect(200)
      await changeRow(`"lastUsedAt" = now() - interval '23 hours'`)
      await call().expect(200)
      expect(await age()).toBe(23)

      await changeRow(`"lastUsedAt" = now() - interval '25 hours'`)
      await call().expect(200)
      expect(await age()).toBe(0)
    })
  })

  it("shows a pause to an account blocked by support, which can still be read", async () => {
    const { body } = await start().expect(200)
    await changeRow(`"blockedAt" = now()`)
    expect((await read().expect(200)).body).toEqual(body)
    expect((await start().expect(503)).body.code).toBe("SYNC_PAUSED")
  })

  describe("with a switch off", () => {
    const setOff = async (values: Parameters<typeof setAccountSwitches>[0]) => {
      await db.query(`DELETE FROM "feature_flag"`)
      await setAccountSwitches(values)
    }

    it("starts nobody when sync is off, and still reads", async () => {
      const { body } = await start().expect(200)
      await setOff({ sync: false })
      expect((await read().expect(200)).body).toEqual(body)
      expect((await start().expect(503)).body.code).toBe("SYNC_PAUSED")
      expect((await start(bob, "bob").expect(503)).body.code).toBe(
        "SYNC_PAUSED",
      )
      expect(await rows()).toHaveLength(1)
    })

    it("pauses without a row", async () => {
      await db.query(`DELETE FROM "feature_flag"`)
      expect((await start().expect(503)).body.code).toBe("SYNC_PAUSED")
    })

    it("pauses a start before it reads the token", async () => {
      await setOff({ sync: false })
      const { body } = await request(app.getHttpServer())
        .post("/v1/account")
        .expect(503)
      expect(body.code).toBe("SYNC_PAUSED")
    })

    it("starts nobody when new accounts are off, and keeps the others", async () => {
      const { body } = await start().expect(200)
      await setOff({ newAccounts: false })
      expect((await start().expect(200)).body).toEqual(body)
      expect((await read().expect(200)).body).toEqual(body)
      expect((await start(bob, "bob").expect(503)).body.code).toBe(
        "NEW_ACCOUNTS_PAUSED",
      )
      expect((await read("bob").expect(200)).body.status).toBe("none")
      expect(await rows()).toHaveLength(1)
    })

    it("still says deleted when new accounts are off", async () => {
      await close()
      await setOff({ newAccounts: false })
      expect((await start().expect(410)).body.code).toBe("ACCOUNT_DELETED")
    })

    it("works for a person signed in when sign-in is off", async () => {
      await setOff({ signInPhone: false, signInWeb: false })
      await start().expect(200)
    })
  })

  it("answers a phone that is too old to sync", async () => {
    await db.query(
      `INSERT INTO "client_version_limit" ("name", "minimumVersion")
       VALUES ('sync', '9.0.0')`,
    )
    await read()
      .set("TimeCalendar-Client", "TimeCalendar/4.0.0 (ios)")
      .expect(200)
  })
})
