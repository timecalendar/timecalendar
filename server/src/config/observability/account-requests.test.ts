import { ServiceUnavailableException } from "@nestjs/common"
import type { NestExpressApplication } from "@nestjs/platform-express"
import { AccountModule } from "modules/account/account.module"
import { AccountTokenVerifier } from "modules/account/identity/account-token-verifier"
import { getPerson } from "modules/account/person"
import request from "supertest"
import { setAccountSwitches } from "test-utils/account/account-switches"
import { noRateLimit } from "test-utils/account/no-rate-limit"
import { TestAccountTokens } from "test-utils/account/test-account-tokens"
import createTestApp from "test-utils/create-test-app"
import { DataSource } from "typeorm"
import { ACCOUNT_METRICS } from "./account-metrics"
import meter from "./meter"

describe("the metrics of the requests about an account", () => {
  const tokens = new TestAccountTokens()
  const add = jest.fn()
  const record = jest.fn()
  let app: NestExpressApplication

  beforeAll(async () => {
    const { createCounter, createHistogram } = meter
    jest
      .spyOn(meter, "createCounter")
      .mockImplementation((name, options) =>
        name === ACCOUNT_METRICS.accountRequests
          ? { add }
          : createCounter.call(meter, name, options),
      )
    jest
      .spyOn(meter, "createHistogram")
      .mockImplementation((name, options) =>
        name === ACCOUNT_METRICS.accountRequestDuration
          ? { record }
          : createHistogram.call(meter, name, options),
      )
    app = await createTestApp(
      { imports: [AccountModule] },
      { overrides: [tokens.override, noRateLimit] },
    )
  })
  beforeEach(async () => {
    add.mockClear()
    record.mockClear()
    await setAccountSwitches()
  })

  const start = (subject = "alice") =>
    request(app.getHttpServer())
      .post("/v1/account")
      .set("Authorization", tokens.header({ subject }))
      .send({
        person: getPerson({ issuer: TestAccountTokens.ISSUER, subject }),
      })
  const read = () => request(app.getHttpServer()).get("/v1/account")

  const expectOne = (route: string, outcome: string) => {
    expect(add.mock.calls).toEqual([[1, { route, outcome }]])
    expect(record.mock.calls).toEqual([
      [expect.any(Number), { route, outcome }],
    ])
    const [[seconds]] = record.mock.calls
    expect(seconds).toBeGreaterThan(0)
    expect(seconds).toBeLessThan(60)
  }

  it("count an account that starts", async () => {
    await start().expect(200)
    expectOne("POST /v1/account", "ok")
  })

  it("count a refusal", async () => {
    await read().expect(401)
    expectOne("GET /v1/account", "refused")
  })

  it("count a pause apart from an error", async () => {
    await app.get(DataSource).query(`DELETE FROM "feature_flag"`)
    await start().expect(503)
    expectOne("POST /v1/account", "paused")
  })

  it("count a login server that does not answer as an error", async () => {
    const verifier = app.get(AccountTokenVerifier, { strict: false })
    const spy = jest
      .spyOn(verifier, "verify")
      .mockRejectedValue(new ServiceUnavailableException())
    await read().set("Authorization", "Bearer token").expect(503)
    spy.mockRestore()
    expectOne("GET /v1/account", "error")
  })

  it("count a deleted account", async () => {
    await app.get(DataSource).query(
      `INSERT INTO "closed_account" ("id", "issuer", "subject")
       VALUES (uuid_generate_v4(), $1, 'alice')`,
      [TestAccountTokens.ISSUER],
    )
    await start().expect(410)
    expectOne("POST /v1/account", "deleted")
  })

  it("never hold the id of an account", async () => {
    await request(app.getHttpServer())
      .get("/v1/closed-accounts/0d52a1f3-0000-4000-8000-000000000001")
      .expect(200)
    expectOne("GET /v1/closed-accounts/:id", "ok")
  })

  it("count a deleted account that is asked for during a pause", async () => {
    await app.get(DataSource).query(`DELETE FROM "feature_flag"`)
    await request(app.getHttpServer())
      .get("/v1/closed-accounts/0d52a1f3-0000-4000-8000-000000000001")
      .expect(200)
    expectOne("GET /v1/closed-accounts/:id", "ok")
  })

  it("count what is not offered apart from an error", async () => {
    const { body } = await start().expect(200)
    add.mockClear()
    record.mockClear()
    // No login administration is set here.
    await request(app.getHttpServer())
      .post("/v1/account/sign-out-others")
      .set("Authorization", tokens.header({ subject: "alice" }))
      .send({ account: body.account.id })
      .expect(503)
    expectOne("POST /v1/account/sign-out-others", "paused")
  })

  it("hold no address that somebody invents", async () => {
    await request(app.getHttpServer()).get("/v1/account/x/y").expect(404)
    expectOne("other", "refused")
  })

  it("ignore the other routes", async () => {
    await request(app.getHttpServer()).get("/v1/accounts").expect(404)
    await request(app.getHttpServer()).get("/v1/sync").expect(404)
    expect(add).not.toHaveBeenCalled()
  })
})
