import { randomUUID } from "node:crypto"
import { once } from "node:events"
import { request as httpRequest } from "node:http"
import type { AddressInfo } from "node:net"
import { Logger } from "@nestjs/common"
import { NestExpressApplication } from "@nestjs/platform-express"
import { ACCOUNT_ERRORS } from "modules/account/errors/account-error.model"
import { AccountRepository } from "modules/account/repositories/account.repository"
import { SYNC_LIMITS } from "modules/sync/kinds/sync-limits"
import { SyncRecord } from "modules/sync/models/sync-record.entity"
import { SyncRepository } from "modules/sync/repositories/sync.repository"
import { SyncModule } from "modules/sync/sync.module"
import request from "supertest"
import { setAccountSwitches } from "test-utils/account/account-switches"
import { TestAccountTokens } from "test-utils/account/test-account-tokens"
import createTestApp from "test-utils/create-test-app"
import {
  createAccount,
  eventChange,
  requestOf,
} from "test-utils/sync/sync-state"
import { DataSource } from "typeorm"

describe("POST /v1/sync", () => {
  const tokens = new TestAccountTokens()
  let app: NestExpressApplication
  let dataSource: DataSource
  let log: jest.SpyInstance

  beforeAll(async () => {
    app = await createTestApp(
      { imports: [SyncModule] },
      { overrides: [tokens.override] },
    )
    await app.listen(0, "127.0.0.1")
    dataSource = app.get(DataSource)
  })

  beforeEach(async () => {
    log = jest.spyOn(Logger.prototype, "log").mockImplementation()
    await setAccountSwitches()
  })

  afterEach(() => jest.restoreAllMocks())

  const post = (subject: string | null, body: string | object) => {
    const sent = request(app.getHttpServer())
      .post("/v1/sync")
      .set("Content-Type", "application/json")
      .set(
        "TimeCalendar-Client",
        "TimeCalendar/4.0.0 (ios; build=57; channel=production; sync=1)",
      )
    if (subject) void sent.set("Authorization", tokens.header({ subject }))
    return sent.send(body)
  }

  const answerOf = (code: keyof typeof ACCOUNT_ERRORS) => {
    const { status, message } = ACCOUNT_ERRORS[code]
    return { statusCode: status, code, message }
  }

  const lines = async () => {
    // The line is written when the connection of the answer is over.
    await new Promise((resolve) => setImmediate(resolve))
    return log.mock.calls
      .map(([line]) => String(line))
      .filter((line) => line.startsWith("Sync "))
  }

  it("answers, and writes one line that says nothing of the content", async () => {
    const subject = randomUUID()
    const account = await createAccount(dataSource, subject)
    const { body } = await post(
      subject,
      requestOf(account, [
        eventChange("one", "event", { title: "Dentiste", newer: 1 }),
        { ...eventChange("two", "other"), kind: "Dentiste" },
      ]),
    ).expect(200)

    expect(body).toMatchObject({
      epoch: account.epoch,
      restart: false,
      results: [
        {
          id: "one",
          status: "ok",
          version: 1,
          refused: [{ field: "newer", reason: "unknown_field" }],
        },
        {
          id: "two",
          status: "refused",
          refused: [{ field: null, reason: "unknown_kind" }],
        },
      ],
      position: 1,
      count: 1,
    })
    expect(await lines()).toEqual([
      expect.stringMatching(
        /^Sync [\da-f]{8}: ok \(200\), ios 4\.0\.0, \d+ ms, account [\da-f]{12}, changes personalEvent=1 unknown=1, results ok=1 refused=1, records 1$/,
      ),
    ])
  })

  it.each([
    ["nobody signed in", null, "UNAUTHENTICATED"],
    ["a person without an account", "nobody", "ACCOUNT_NOT_STARTED"],
  ] as const)("refuses %s", async (_name, subject, code) => {
    const account = { id: randomUUID(), epoch: randomUUID(), subject: "" }
    const answer = await post(subject, requestOf(account))
    expect(answer.status).toBe(ACCOUNT_ERRORS[code].status)
    expect(answer.body).toEqual(answerOf(code))
    expect(await lines()).toEqual([
      expect.stringContaining(`: refused (${answer.status})`),
    ])
  })

  it.each([
    [
      "when sync is off",
      `UPDATE "feature_flag" SET "enabled" = false`,
      "SYNC_PAUSED",
      "paused (503)",
    ],
    [
      "to an app that is too old",
      `INSERT INTO "client_version_limit" ("name", "minimumVersion")
       VALUES ('sync', '4.0.1')`,
      "UPDATE_REQUIRED",
      "too_old (426)",
    ],
    [
      "to an account that support blocked",
      `UPDATE "account" SET "blockedAt" = now()`,
      "SYNC_PAUSED",
      "paused (503)",
    ],
  ] as const)("writes nothing %s", async (_name, query, code, line) => {
    const subject = randomUUID()
    const account = await createAccount(dataSource, subject)
    await dataSource.query(query)

    const answer = await post(
      subject,
      requestOf(account, [eventChange("one", "event")]),
    )
    expect(answer.status).toBe(ACCOUNT_ERRORS[code].status)
    expect(answer.body).toEqual(answerOf(code))
    expect(await dataSource.manager.count(SyncRecord)).toBe(0)
    expect(await lines()).toEqual([expect.stringContaining(line)])
  })

  it("sees a deletion that ended after the account was first read", async () => {
    const subject = randomUUID()
    const account = await createAccount(dataSource, subject)
    const { find } = AccountRepository.prototype
    jest
      .spyOn(AccountRepository.prototype, "find")
      .mockImplementationOnce(async function (this: AccountRepository, login) {
        const found = await find.call(this, login)
        await dataSource.query(
          `WITH gone AS (DELETE FROM "account" WHERE "id" = $1 RETURNING *)
           INSERT INTO "closed_account" ("id", "issuer", "subject")
           SELECT "id", "issuer", "subject" FROM gone`,
          [account.id],
        )
        return found
      })

    const answer = await post(
      subject,
      requestOf(account, [eventChange("one", "event")]),
    ).expect(410)
    expect(answer.body).toEqual(answerOf("ACCOUNT_DELETED"))
    expect(await dataSource.manager.count(SyncRecord)).toBe(0)
    expect(await lines()).toEqual([expect.stringContaining("deleted (410)")])
  })

  it("refuses a text cut in the middle, and applies nothing of it", async () => {
    const subject = randomUUID()
    const account = await createAccount(dataSource, subject)
    const whole = JSON.stringify(
      requestOf(account, [eventChange("one", "event")]),
    )
    const answer = await post(subject, whole.slice(0, -20)).expect(400)

    expect(answer.body).toEqual(answerOf("INVALID_REQUEST"))
    expect(await dataSource.manager.count(SyncRecord)).toBe(0)
  })

  it("applies nothing when the connection stops in the middle of the body", async () => {
    const subject = randomUUID()
    const account = await createAccount(dataSource, subject)
    const whole = JSON.stringify(
      requestOf(account, [eventChange("one", "event")]),
    )
    const { port } = app.getHttpServer().address() as AddressInfo
    // The server reads the body from this moment on.
    const arrived = once(app.getHttpServer(), "request")
    const sent = httpRequest({
      port,
      host: "127.0.0.1",
      method: "POST",
      path: "/v1/sync",
      headers: {
        "Content-Type": "application/json",
        "Content-Length": Buffer.byteLength(whole),
        Authorization: tokens.header({ subject }),
      },
    })
    sent.write(whole.slice(0, 100))
    await arrived
    const closed = once(sent, "error")
    sent.destroy(new Error("The phone lost its network"))
    await closed

    // Not an error of the server: the alerts count those. The server learns
    // that the phone is gone a little after the phone.
    const end = Date.now() + 5000
    while ((await lines()).length === 0 && Date.now() < end)
      await new Promise((resolve) => setTimeout(resolve, 10))
    expect(await lines()).toEqual([expect.stringContaining(": refused (400)")])

    // The device sends it again, and it is a first time.
    const { body } = await post(subject, whole).expect(200)
    expect(body.results).toEqual([{ id: "one", status: "ok", version: 1 }])
    expect(await dataSource.manager.count(SyncRecord)).toBe(1)
  })

  it("answers 60 requests a minute for one account, then says when to return", async () => {
    const [subject, other] = [randomUUID(), randomUUID()]
    const account = await createAccount(dataSource, subject)
    const otherAccount = await createAccount(dataSource, other)
    const statuses: number[] = []
    for (let sent = 0; sent < SYNC_LIMITS.requestsPerMinute; sent++)
      statuses.push((await post(subject, requestOf(account))).status)
    expect(new Set(statuses)).toEqual(new Set([200]))

    const refused = await post(subject, requestOf(account)).expect(429)
    expect(refused.body).toEqual(answerOf("TOO_MANY_REQUESTS"))
    const seconds = Number(refused.headers["retry-after"])
    expect(seconds).toBeGreaterThan(0)
    expect(seconds).toBeLessThanOrEqual(60)
    await post(other, requestOf(otherAccount)).expect(200)
  })

  it("reuses the guard-loaded account without a second unlocked SELECT on warm no-op polls", async () => {
    const subject = randomUUID()
    const account = await createAccount(dataSource, subject)
    await post(
      subject,
      requestOf(account, [eventChange("one", "event")]),
    ).expect(200)

    const findAccount = jest.spyOn(SyncRepository.prototype, "findAccount")
    const lockAccount = jest.spyOn(SyncRepository.prototype, "lockAccount")

    const { body } = await post(subject, requestOf(account, [], 1)).expect(200)

    expect(body).toEqual({
      epoch: account.epoch,
      restart: false,
      restores: null,
      results: [],
      records: [],
      position: 1,
      more: false,
      count: 1,
    })
    expect(findAccount).not.toHaveBeenCalled()
    expect(lockAccount).not.toHaveBeenCalled()
  })

  it("sees a deletion between guard and sync on a download request too", async () => {
    const subject = randomUUID()
    const account = await createAccount(dataSource, subject)
    await post(
      subject,
      requestOf(account, [eventChange("one", "event")]),
    ).expect(200)

    const { find } = AccountRepository.prototype
    jest
      .spyOn(AccountRepository.prototype, "find")
      .mockImplementationOnce(async function (this: AccountRepository, login) {
        const found = await find.call(this, login)
        await dataSource.query(
          `WITH gone AS (DELETE FROM "account" WHERE "id" = $1 RETURNING *)
           INSERT INTO "closed_account" ("id", "issuer", "subject")
           SELECT "id", "issuer", "subject" FROM gone`,
          [account.id],
        )
        return found
      })

    const answer = await post(subject, requestOf(account, [], 0)).expect(410)
    expect(answer.body).toEqual(answerOf("ACCOUNT_DELETED"))
  })
})
