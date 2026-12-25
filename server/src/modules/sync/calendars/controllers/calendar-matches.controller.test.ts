import { randomUUID } from "node:crypto"
import { NestExpressApplication } from "@nestjs/platform-express"
import { AccountModule } from "modules/account/account.module"
import { ACCOUNT_ERRORS } from "modules/account/errors/account-error.model"
import { calendarFactory } from "modules/calendar/factories/calendar.factory"
import { Calendar } from "modules/calendar/models/calendar.entity"
import { SyncService } from "modules/sync/engine/sync.service"
import { SYNC_LIMITS } from "modules/sync/kinds/sync-limits"
import { SyncModule } from "modules/sync/sync.module"
import { CALENDAR_MATCHES_RATE_LIMIT } from "modules/sync/sync-rate-limit"
import request from "supertest"
import { setAccountSwitches } from "test-utils/account/account-switches"
import { TestAccountTokens } from "test-utils/account/test-account-tokens"
import createTestApp from "test-utils/create-test-app"
import {
  calendarChange,
  createAccount,
  personOf,
  requestOf,
  type TestAccount,
} from "test-utils/sync/sync-state"
import { DataSource } from "typeorm"

const URL = "https://ade.example.test/ics?resources="

describe("POST /v1/account/calendar-matches", () => {
  const tokens = new TestAccountTokens()
  let app: NestExpressApplication
  let dataSource: DataSource
  let service: SyncService
  let account: TestAccount

  beforeAll(async () => {
    app = await createTestApp(
      // As in the server: both have routes with a limit.
      { imports: [AccountModule, SyncModule] },
      { overrides: [tokens.override] },
    )
    dataSource = app.get(DataSource)
    service = app.get(SyncService)
  })

  beforeEach(async () => {
    await setAccountSwitches()
    // The limit counts a person: each test has one of its own.
    account = await createAccount(dataSource, randomUUID())
  })

  const ask = (sent: unknown, { id, subject } = account) =>
    request(app.getHttpServer())
      .post("/v1/account/calendar-matches")
      .set("Authorization", tokens.header({ subject }))
      .send({ account: id, tokens: sent })

  const matchesOf = async (...sent: string[]) =>
    (await ask(sent).expect(200)).body

  const importLink = (resource: number, changed: Partial<Calendar> = {}) =>
    calendarFactory().create({ url: `${URL}${resource}`, ...changed })

  const add = (subscription: string, { token }: Calendar, to = account) =>
    service.sync(
      { ...personOf(to.subject), issuer: TestAccountTokens.ISSUER },
      requestOf(to, [calendarChange(subscription, subscription, token)]),
    )

  /** Every row about accounts and calendars. */
  const everything = async () => {
    const [rows] = await dataSource.query(
      `SELECT (SELECT json_agg(a) FROM "account" a) AS "accounts",
              (SELECT json_agg(r) FROM "sync_record" r) AS "records",
              (SELECT json_agg(s) FROM "sync_accepted" s) AS "accepted",
              (SELECT json_agg(l) FROM "account_calendar" l) AS "links",
              (SELECT json_agg(c) FROM "calendar" c) AS "calendars"`,
    )
    return rows
  }

  it("finds the calendars that the account already has, and stores nothing", async () => {
    const [mine, copy, other] = [
      await importLink(1),
      await importLink(1),
      await importLink(2),
    ]
    await add("sub-1", mine)
    await add("sub-2", other)
    const before = await everything()

    const { matches } = await matchesOf(copy.token, mine.token, copy.token)
    expect(matches).toHaveLength(2)
    expect(matches).toEqual(
      expect.arrayContaining([
        { token: copy.token, subscription: "sub-1" },
        { token: mine.token, subscription: "sub-1" },
      ]),
    )
    expect(await everything()).toEqual(before)
  })

  it("tells apart by nothing a wrong token, a deleted calendar, and one of somebody else", async () => {
    const bob = await createAccount(dataSource, randomUUID())
    const [mine, ofBob, deleted] = [
      await importLink(1),
      await importLink(2),
      await importLink(1),
    ]
    await add("sub-1", mine)
    await add("sub-1", ofBob, bob)
    await dataSource.manager.softDelete(Calendar, { id: deleted.id })

    expect(
      await matchesOf("unknown", ofBob.token, deleted.token, "", "a\0b"),
    ).toEqual({ matches: [] })
  })

  it("does not find a calendar that was removed from the account", async () => {
    const mine = await importLink(1)
    await add("sub-1", mine)
    await dataSource.query(`UPDATE "account_calendar" SET "deletedAt" = now()`)
    expect(await matchesOf(mine.token)).toEqual({ matches: [] })
  })

  it.each([
    [
      "more tokens than an account may ask about",
      Array.from({ length: SYNC_LIMITS.calendarMatches + 1 }, String),
    ],
    ["a token that is no text", [12]],
    ["no list", "token"],
  ])("refuses %s", async (_name, sent) => {
    const { body } = await ask(sent).expect(400)
    const { message } = ACCOUNT_ERRORS.INVALID_REQUEST
    expect(body).toEqual({ statusCode: 400, code: "INVALID_REQUEST", message })
  })

  it("accepts as many tokens as the limit, and none", async () => {
    const mine = await importLink(1)
    await add("sub-1", mine)
    const many = Array.from(
      { length: SYNC_LIMITS.calendarMatches - 1 },
      (_, index) => `token-${index}`,
    )
    expect(await matchesOf(...many, mine.token)).toEqual({
      matches: [{ token: mine.token, subscription: "sub-1" }],
    })
    expect(await matchesOf()).toEqual({ matches: [] })
  })

  it("answers a few requests a minute, then says when to return", async () => {
    for (let sent = 0; sent < CALENDAR_MATCHES_RATE_LIMIT.limit; sent++)
      await ask([]).expect(200)
    const refused = await ask([]).expect(429)
    expect(refused.body.code).toBe("TOO_MANY_REQUESTS")
    expect(Number(refused.headers["retry-after"])).toBeGreaterThan(0)

    // Another student of the same school, behind the same address.
    await ask([], await createAccount(dataSource, randomUUID())).expect(200)
  })

  it("pauses with the sync", async () => {
    await dataSource.query(`UPDATE "feature_flag" SET "enabled" = false`)
    const { body } = await ask([]).expect(503)
    expect(body.code).toBe("SYNC_PAUSED")
  })
})
