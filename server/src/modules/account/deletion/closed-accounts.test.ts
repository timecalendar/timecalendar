import { randomInt, randomUUID } from "node:crypto"
import { RedisThrottlerStorage } from "@lyrolab/nest-shared/rate-limit"
import { CLOSED_ACCOUNTS_LIMIT } from "modules/account/deletion/controllers/closed-account.controller"
import request from "supertest"
import { DeletionApp } from "test-utils/account/deletion-app"

describe("GET /v1/closed-accounts/{id}", () => {
  const test = new DeletionApp({ countsRequests: true })
  beforeAll(() => test.start())
  afterAll(() => test.stop())

  /** Each test has its own address: the counts live in Redis for a minute. */
  const newAddress = () =>
    `2001:db8:${randomInt(65_536).toString(16)}:${randomInt(65_536).toString(16)}::1`
  const ask = (id: string, address = newAddress()) =>
    request(test.app.getHttpServer())
      .get(`/v1/closed-accounts/${id}`)
      .set("X-Forwarded-For", address)

  it("says yes for a deleted account, and no for any other id", async () => {
    const open = await test.addAccount("alice")
    const closed = randomUUID()
    await test.db.query(
      `INSERT INTO "closed_account" ("id", "issuer", "subject") VALUES ($1, 'login', 'bob')`,
      [closed],
    )

    const answers = await Promise.all(
      [closed, open, randomUUID()].map((id) => ask(id)),
    )

    expect(answers.map(({ status, body }) => [status, body])).toEqual([
      [200, { closed: true }],
      [200, { closed: false }],
      [200, { closed: false }],
    ])
  })

  it("refuses what is not an id", async () => {
    const answer = await ask("alice")
    expect(answer.status).toBe(400)
    expect(answer.body.code).toBe("INVALID_REQUEST")
  })

  it("limits the requests of one address, and not of another", async () => {
    const id = randomUUID()
    const address = newAddress()
    const count = jest.spyOn(RedisThrottlerStorage.prototype, "increment")
    expect((await ask(id, address)).status).toBe(200)
    const [sameAddress] = count.mock.calls
    const [storage] = count.mock.contexts
    count.mockRestore()

    // The next ones up to the limit are counted where the route counts them.
    for (let sent = 2; sent < CLOSED_ACCOUNTS_LIMIT; sent++)
      await storage.increment(...sameAddress)
    expect((await ask(id, address)).status).toBe(200)
    const refused = await ask(id, address)

    expect(refused.status).toBe(429)
    expect(refused.body.code).toBe("TOO_MANY_REQUESTS")
    expect(Number(refused.headers["retry-after"])).toBeGreaterThan(0)
    expect((await ask(id)).status).toBe(200)
  })
})
