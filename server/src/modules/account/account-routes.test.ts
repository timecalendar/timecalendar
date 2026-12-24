import { NestExpressApplication } from "@nestjs/platform-express"
import { createOpenApiDocument } from "config/swagger"
import { AccountModule } from "modules/account/account.module"
import { ACCOUNT_ERRORS } from "modules/account/errors/account-error.model"
import { ClientConfigurationModule } from "modules/client-configuration/client-configuration.module"
import { SyncModule } from "modules/sync/sync.module"
import request from "supertest"
import { TestAccountTokens } from "test-utils/account/test-account-tokens"
import createTestApp from "test-utils/create-test-app"
import { DataSource } from "typeorm"

/** A ticket that writes a route removes it from here. */
const NOT_OFFERED = [
  "delete /v1/account",
  "get /v1/account",
  "get /v1/closed-accounts/{id}",
  "post /v1/account",
  "post /v1/account/calendar-matches",
  "post /v1/account/sign-out-others",
  "post /v1/sync",
]
const WRITTEN = ["get /v1/client-configuration"]

/** Everything else needs a signed-in person. */
const PUBLIC = ["get /v1/client-configuration", "get /v1/closed-accounts/{id}"]

describe("the routes of accounts and sync", () => {
  const tokens = new TestAccountTokens()
  let app: NestExpressApplication
  let dataSource: DataSource
  let operations: Record<string, { security?: unknown; responses: object }>

  beforeAll(async () => {
    app = await createTestApp(
      { imports: [AccountModule, ClientConfigurationModule, SyncModule] },
      { overrides: [tokens.override] },
    )
    dataSource = app.get(DataSource)
    operations = Object.fromEntries(
      Object.entries(createOpenApiDocument(app).paths).flatMap(
        ([path, methods]) =>
          Object.entries(methods).map(([method, operation]) => [
            `${method} ${path}`,
            operation,
          ]),
      ),
    )
  })

  const call = (route: string) => {
    const [method, path] = route.split(" ")
    return request(app.getHttpServer())[method as "get" | "post" | "delete"](
      path.replace("{id}", "0d52a1f3-0000-4000-8000-000000000001"),
    )
  }

  const rows = async () => {
    const [counts] = await dataSource.query(
      `SELECT (SELECT json_agg(a) FROM "account" a) AS "accounts",
              (SELECT count(*)::int FROM "closed_account") AS "closed",
              (SELECT count(*)::int FROM "sync_record") AS "records",
              (SELECT count(*)::int FROM "sync_accepted") AS "accepted",
              (SELECT count(*)::int FROM "account_calendar") AS "calendars"`,
    )
    return counts
  }

  it("are all listed here", () => {
    expect(Object.keys(operations).sort()).toEqual(
      [...NOT_OFFERED, ...WRITTEN].sort(),
    )
  })

  it("ask for a signed-in person, except the public ones", () => {
    const open = Object.keys(operations).filter(
      (route) => !operations[route].security,
    )
    expect(open.sort()).toEqual(PUBLIC)
  })

  describe.each(NOT_OFFERED)("%s", (route) => {
    it.each([
      ["nobody signed in", undefined, undefined],
      ["a refused token", "Bearer nonsense", undefined],
      ["a signed-in person", tokens.header({ subject: "alice" }), undefined],
      [
        "a body that means nothing",
        tokens.header({ subject: "alice" }),
        { unknown: [1, null] },
      ],
    ])("says that it is not offered to %s", async (_who, header, body) => {
      await dataSource.query(
        `INSERT INTO "account" ("issuer", "subject") VALUES ($1, 'alice')`,
        [TestAccountTokens.ISSUER],
      )
      const before = await rows()

      const sent = call(route)
      if (header) void sent.set("Authorization", header)
      const answer = await (body ? sent.send(body) : sent)

      expect(answer.status).toBe(503)
      expect(answer.body).toEqual({
        statusCode: 503,
        code: "NOT_OFFERED",
        message: ACCOUNT_ERRORS.NOT_OFFERED.message,
      })
      expect(await rows()).toEqual(before)
    })
  })

  it("say in the document which codes they answer", () => {
    const codes = (route: string) =>
      Object.values(operations[route].responses).flatMap((response) =>
        Object.keys(response.content?.["application/json"]?.examples ?? {}),
      )

    for (const route of NOT_OFFERED) {
      expect(codes(route)).toContain("NOT_OFFERED")
    }
    const documented = NOT_OFFERED.flatMap(codes)
    expect([...new Set(documented)].sort()).toEqual(
      Object.keys(ACCOUNT_ERRORS).sort(),
    )
  })
})
