import { Body, Controller, Delete, HttpCode, Post } from "@nestjs/common"
import { NestExpressApplication } from "@nestjs/platform-express"
import {
  NamedAccount,
  NamedAccountRoute,
} from "modules/account/access/named-account"
import { RequiresSync } from "modules/account/access/requires-sync"
import { ApiAccountErrors } from "modules/account/errors/api-account-errors.decorator"
import { AccountIdentityModule } from "modules/account/identity/account-identity.module"
import type { Account } from "modules/account/models/account.entity"
import request from "supertest"
import { setAccountSwitches } from "test-utils/account/account-switches"
import { noRateLimit } from "test-utils/account/no-rate-limit"
import { TestAccountTokens } from "test-utils/account/test-account-tokens"
import createTestApp from "test-utils/create-test-app"
import { DataSource } from "typeorm"

const LIMIT = { name: "probe", limit: 10, ttl: 60_000 }

/** Written as the route of sync will be. */
@Controller("probe/sync")
@RequiresSync()
class SyncProbeController {
  @Post()
  @HttpCode(200)
  @NamedAccountRoute(LIMIT)
  @ApiAccountErrors("OTHER_ACCOUNT")
  sync(@NamedAccount() account: Account, @Body() body: unknown) {
    return { id: account.id, body }
  }
}

/** Written as the routes that delete and sign out will be. */
@Controller("probe/leave")
class LeaveProbeController {
  @Delete()
  @NamedAccountRoute(LIMIT)
  @ApiAccountErrors("OTHER_ACCOUNT")
  leave(@NamedAccount() account: Account) {
    return { id: account.id }
  }
}

const NEW_PHONE = "TimeCalendar/4.1.0 (ios)"
const OLD_PHONE = "TimeCalendar/4.0.0 (ios)"
const WEB = "TimeCalendar/1.0.0 (web)"

describe("the guards of the routes about an account", () => {
  const tokens = new TestAccountTokens()
  let app: NestExpressApplication
  let db: DataSource
  let alice: string
  let bob: string

  beforeAll(async () => {
    app = await createTestApp(
      {
        imports: [AccountIdentityModule],
        controllers: [SyncProbeController, LeaveProbeController],
      },
      { overrides: [tokens.override, noRateLimit] },
    )
    db = app.get(DataSource)
  })
  beforeEach(async () => {
    await setAccountSwitches()
    ;[{ id: alice }, { id: bob }] = await db.query(
      `INSERT INTO "account" ("issuer", "subject")
       VALUES ($1, 'alice'), ($1, 'bob') RETURNING "id"`,
      [TestAccountTokens.ISSUER],
    )
  })

  const sync = (body: object, subject = "alice", client = NEW_PHONE) =>
    request(app.getHttpServer())
      .post("/probe/sync")
      .set("Authorization", tokens.header({ subject }))
      .set("TimeCalendar-Client", client)
      .send(body)
  const leave = (body: object, subject = "alice", client = NEW_PHONE) =>
    request(app.getHttpServer())
      .delete("/probe/leave")
      .set("Authorization", tokens.header({ subject }))
      .set("TimeCalendar-Client", client)
      .send(body)
  const ROUTES: [string, typeof sync][] = [
    ["sync", sync],
    ["leaving", leave],
  ]

  describe.each(ROUTES)("%s", (_name, call) => {
    it("receives the account of the person", async () => {
      const { body, headers } = await call({ account: alice }).expect(200)
      expect(body.id).toBe(alice)
      expect(headers["cache-control"]).toBe("no-store")
      await call({ account: alice.toUpperCase() }).expect(200)
    })

    it.each([
      ["with an account", "alice"],
      ["without one", "carol"],
    ])(
      "tells a person %s that the named one is somebody else's",
      async (_who, subject) => {
        const deleted = "0d52a1f3-0000-4000-8000-00000000000c"
        await db.query(`INSERT INTO "closed_account" ("id") VALUES ($1)`, [
          deleted,
        ])
        for (const account of [bob, deleted]) {
          const { body } = await call({ account }, subject).expect(409)
          expect(body.code).toBe("OTHER_ACCOUNT")
        }
      },
    )

    it.each([{}, { account: null }, { account: "nonsense" }, [], { id: "x" }])(
      "refuses the body %j",
      async (sent) => {
        const { body } = await call(sent).expect(400)
        expect(body.code).toBe("INVALID_REQUEST")
      },
    )

    it.each([
      ["with another account", "alice"],
      ["without one", "carol"],
    ])(
      "tells a person %s that the named one exists nowhere",
      async (_who, subject) => {
        const account = "0d52a1f3-0000-4000-8000-000000000001"
        const { body } = await call({ account }, subject).expect(404)
        expect(body.code).toBe("ACCOUNT_NOT_STARTED")
      },
    )

    it("says that the account was deleted", async () => {
      await db.query(
        `WITH gone AS (DELETE FROM "account" WHERE "id" = $1 RETURNING *)
         INSERT INTO "closed_account" ("id", "issuer", "subject")
         SELECT "id", "issuer", "subject" FROM gone`,
        [alice],
      )
      const { body } = await call({ account: alice }).expect(410)
      expect(body.code).toBe("ACCOUNT_DELETED")
    })

    it("tells a closed login about the account it names, not about its own", async () => {
      const [own, others, forgotten, nowhere] = ["a", "b", "c", "d"].map(
        (last) => `0d52a1f3-0000-4000-8000-00000000000${last}`,
      )
      await db.query(
        `INSERT INTO "closed_account" ("id", "issuer", "subject")
         VALUES ($2, $1, 'carol'), ($3, $1, 'dave'), ($4, NULL, NULL)`,
        [TestAccountTokens.ISSUER, own, others, forgotten],
      )
      const answers = [
        [own, 410, "ACCOUNT_DELETED"],
        [bob, 409, "OTHER_ACCOUNT"],
        [others, 409, "OTHER_ACCOUNT"],
        [forgotten, 409, "OTHER_ACCOUNT"],
        [nowhere, 404, "ACCOUNT_NOT_STARTED"],
      ] as const
      for (const [account, status, code] of answers) {
        const { body } = await call({ account }, "carol").expect(status)
        expect(body.code).toBe(code)
      }
    })
  })

  const pauses = async (call: typeof sync, client?: string) => {
    const { status, body } = await call({ account: alice }, "alice", client)
    return status === 200 ? "ok" : body.code
  }

  it("keeps the whole body for the route", async () => {
    const sent = { account: alice, changes: [{ newField: 1 }] }
    expect((await sync(sent).expect(200)).body.body).toEqual(sent)
  })

  it("pauses sync, and lets people leave", async () => {
    await db.query(`UPDATE "feature_flag" SET "enabled" = false`)
    expect(await pauses(sync)).toBe("SYNC_PAUSED")
    expect(await pauses(leave)).toBe("ok")
  })

  it("asks an old phone to update, and lets it leave", async () => {
    await db.query(
      `INSERT INTO "client_version_limit" ("name", "minimumVersion")
       VALUES ('sync', '4.1.0')`,
    )
    expect(await pauses(sync, OLD_PHONE)).toBe("UPDATE_REQUIRED")
    expect(await pauses(sync, "nonsense")).toBe("UPDATE_REQUIRED")
    expect(await pauses(sync, NEW_PHONE)).toBe("ok")
    expect(await pauses(sync, WEB)).toBe("ok")
    expect(await pauses(leave, OLD_PHONE)).toBe("ok")
  })

  it("pauses an account blocked by support, and lets it leave", async () => {
    await db.query(`UPDATE "account" SET "blockedAt" = now() WHERE "id" = $1`, [
      alice,
    ])
    expect(await pauses(sync)).toBe("SYNC_PAUSED")
    expect(await pauses(leave)).toBe("ok")
    await sync({ account: bob }, "bob").expect(200)
  })

  it("answers the pause before it reads the token", async () => {
    await db.query(`DELETE FROM "feature_flag"`)
    const { body } = await request(app.getHttpServer())
      .post("/probe/sync")
      .expect(503)
    expect(body.code).toBe("SYNC_PAUSED")
  })
})
