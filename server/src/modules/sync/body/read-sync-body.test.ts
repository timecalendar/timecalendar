import { NestExpressApplication } from "@nestjs/platform-express"
import { gzipSync } from "node:zlib"
import { AccountModule } from "modules/account/account.module"
import {
  ACCOUNT_ERRORS,
  type AccountErrorCode,
} from "modules/account/errors/account-error.model"
import { SyncModule } from "modules/sync/sync.module"
import request from "supertest"
import createTestApp from "test-utils/create-test-app"

const KB = 1024

/** A JSON body of exactly this many bytes. */
const bodyOf = (bytes: number) => `{"a":"${"x".repeat(bytes - 8)}"}`

describe("the body of a request", () => {
  let app: NestExpressApplication

  beforeAll(async () => {
    app = await createTestApp({ imports: [AccountModule, SyncModule] })
  })

  const post = (path: string, body: string | Buffer, headers = {}) => {
    const sent = request(app.getHttpServer())
      .post(path)
      .set({ "Content-Type": "application/json", ...headers })
      .serialize((value) => value as string)
    return sent.send(body)
  }

  const answerOf = (code: AccountErrorCode) => {
    const { status, message } = ACCOUNT_ERRORS[code]
    return { statusCode: status, code, message }
  }

  // The route itself answers NOT_OFFERED until its ticket: the body was read.
  it.each([
    ["is small", bodyOf(20), "NOT_OFFERED"],
    ["is above 100 kB", bodyOf(150 * KB), "NOT_OFFERED"],
    ["is exactly 1 MB", bodyOf(KB * KB), "NOT_OFFERED"],
    ["is above 1 MB", bodyOf(KB * KB + 1), "TOO_LARGE"],
    ["is cut", '{"account": "0d52', "INVALID_REQUEST"],
    ["is not an object", "12", "INVALID_REQUEST"],
  ] as const)("of /v1/sync that %s", async (_name, body, code) => {
    const answer = await post("/v1/sync", body)

    expect(answer.status).toBe(ACCOUNT_ERRORS[code].status)
    expect(answer.body).toEqual(answerOf(code))
  })

  it.each([
    ["a form", "a=1", { "Content-Type": "application/x-www-form-urlencoded" }],
    ["an unknown packing", "{}", { "Content-Encoding": "nonsense" }],
  ])("of /v1/sync in %s has our shape", async (_name, body, headers) => {
    const answer = await post("/v1/sync", body, headers).expect(400)
    expect(answer.body).toEqual(answerOf("INVALID_REQUEST"))
  })

  it("of /v1/sync is measured once unpacked", async () => {
    const answer = await post("/v1/sync", gzipSync(bodyOf(2 * KB * KB)), {
      "Content-Encoding": "gzip",
    }).expect(413)
    expect(answer.body).toEqual(answerOf("TOO_LARGE"))
  })

  it("lets a browser read why it was refused", async () => {
    const answer = await post("/v1/sync", "{", {
      Origin: "https://example.test",
    }).expect(400)
    expect(answer.headers["access-control-allow-origin"]).toBe("*")
  })

  it("keeps the limit and the answer of the other routes", async () => {
    const tooLarge = await post("/v1/account", bodyOf(150 * KB)).expect(413)
    expect(tooLarge.body).toEqual({
      statusCode: 413,
      message: "request entity too large",
    })
    const cut = await post("/v1/account", "{").expect(400)
    expect(cut.body).toMatchObject({ statusCode: 400, error: "Bad Request" })
  })
})
