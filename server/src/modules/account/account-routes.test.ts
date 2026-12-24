import { NestExpressApplication } from "@nestjs/platform-express"
import { createOpenApiDocument } from "config/swagger"
import { AccountModule } from "modules/account/account.module"
import { ACCOUNT_ERRORS } from "modules/account/errors/account-error.model"
import { getPerson } from "modules/account/person"
import { ClientConfigurationModule } from "modules/client-configuration/client-configuration.module"
import { SyncModule } from "modules/sync/sync.module"
import request from "supertest"
import { setAccountSwitches } from "test-utils/account/account-switches"
import { TestAccountTokens } from "test-utils/account/test-account-tokens"
import createTestApp from "test-utils/create-test-app"
import { DataSource } from "typeorm"

/** A ticket that writes a route removes it from here. */
const NOT_OFFERED = [
  "delete /v1/account",
  "get /v1/closed-accounts/{id}",
  "post /v1/account/sign-out-others",
]
const WRITTEN = [
  "get /v1/account",
  "get /v1/client-configuration",
  "post /v1/account",
  "post /v1/account/calendar-matches",
  "post /v1/sync",
]
/** Comes with the module of the switches, and is about no account. */
const FEATURE_FLAG_ROUTE = "get /feature-flags/evaluate"

/** Everything else needs a signed-in person. */
const PUBLIC = [
  FEATURE_FLAG_ROUTE,
  "get /v1/client-configuration",
  "get /v1/closed-accounts/{id}",
]

/**
 * The signed-in routes whose request names neither an account nor a person. They
 * can only be about the person of the token. Any other route must name one: this
 * file then calls it with the token of another person.
 */
const NAMES_NOBODY = ["get /v1/account"]

describe("the routes of accounts and sync", () => {
  const tokens = new TestAccountTokens()
  let app: NestExpressApplication
  let dataSource: DataSource
  let operations: Record<
    string,
    { security?: unknown; responses: object; requestBody?: any }
  >
  let schemas: Record<string, any>

  beforeAll(async () => {
    app = await createTestApp(
      { imports: [AccountModule, ClientConfigurationModule, SyncModule] },
      { overrides: [tokens.override] },
    )
    dataSource = app.get(DataSource)
    const document = createOpenApiDocument(app)
    schemas = document.components?.schemas ?? {}
    operations = Object.fromEntries(
      Object.entries(document.paths).flatMap(([path, methods]) =>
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
      [FEATURE_FLAG_ROUTE, ...NOT_OFFERED, ...WRITTEN].sort(),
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

  /** What the request names: `account`, `person`, or nothing. */
  const nameIn = (route: string) => {
    const reference =
      operations[route].requestBody?.content["application/json"].schema.$ref
    const properties = schemas[reference?.split("/").pop()]?.properties ?? {}
    return ["account", "person"].find((name) => name in properties)
  }

  it("name an account or a person, or are known not to", () => {
    const nameless = Object.keys(operations)
      .filter((route) => operations[route].security)
      .filter((route) => !nameIn(route))
    expect(nameless.sort()).toEqual(NAMES_NOBODY)
  })

  const SIGNED_IN = WRITTEN.filter((route) => !PUBLIC.includes(route))

  describe.each(SIGNED_IN)("%s", (route) => {
    let alice: string

    beforeEach(async () => {
      await setAccountSwitches()
      ;[{ id: alice }] = await dataSource.query(
        `INSERT INTO "account" ("issuer", "subject")
         VALUES ($1, 'alice'), ($1, 'bob') RETURNING "id"`,
        [TestAccountTokens.ISSUER],
      )
    })

    it("refuses the token of another person", async () => {
      const before = await rows()
      const name = nameIn(route)
      const answer = await call(route)
        .set("Authorization", tokens.header({ subject: "bob" }))
        .send(
          name && {
            [name]:
              name === "account"
                ? alice
                : getPerson({
                    issuer: TestAccountTokens.ISSUER,
                    subject: "alice",
                  }),
          },
        )

      if (name) {
        expect(answer.status).toBe(409)
        expect(answer.body.code).toBe("OTHER_ACCOUNT")
      }
      expect(JSON.stringify(answer.body)).not.toContain(alice)
      expect(await rows()).toEqual(before)
    })

    it.each([
      ["nobody signed in", undefined],
      ["a refused token", "Bearer nonsense"],
    ])("refuses %s", async (_who, header) => {
      const before = await rows()
      const sent = call(route)
      if (header) void sent.set("Authorization", header)
      const { status, body } = await sent
      expect(status).toBe(401)
      expect(body.code).toBe("UNAUTHENTICATED")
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
    const documented = [...NOT_OFFERED, ...WRITTEN].flatMap(codes)
    expect([...new Set(documented)].sort()).toEqual(
      Object.keys(ACCOUNT_ERRORS).sort(),
    )
  })
})
