import {
  BadRequestException,
  Controller,
  ForbiddenException,
  Get,
  HttpException,
  Param,
  ParseUUIDPipe,
  ServiceUnavailableException,
} from "@nestjs/common"
import { NestExpressApplication } from "@nestjs/platform-express"
import { readdirSync, readFileSync } from "node:fs"
import { join } from "node:path"
import { ApiAccountErrors } from "modules/account/errors/api-account-errors.decorator"
import type { AccountIdentity } from "modules/account/identity/account-identity"
import {
  SignedInPerson,
  SignedInRoute,
} from "modules/account/identity/account-identity.decorators"
import { AccountIdentityModule } from "modules/account/identity/account-identity.module"
import { AccountTokenVerifier } from "modules/account/identity/account-token-verifier"
import request from "supertest"
import { TestAccountTokens } from "test-utils/account/test-account-tokens"
import createTestApp from "test-utils/create-test-app"

@Controller("probe")
class ProbeController {
  @Get()
  @SignedInRoute()
  @ApiAccountErrors("UNAUTHENTICATED")
  whoAmI(@SignedInPerson() person: AccountIdentity) {
    return person
  }

  @Get("error/:status")
  @ApiAccountErrors("INVALID_REQUEST")
  fail(@Param("status") status: string) {
    if (status === "400") throw new BadRequestException("details")
    if (status === "403") throw new ForbiddenException("details")
    throw new HttpException("details", Number(status))
  }

  @Get("id/:id")
  @ApiAccountErrors("INVALID_REQUEST")
  readId(@Param("id", ParseUUIDPipe) id: string) {
    return id
  }
}

const metadata = {
  imports: [AccountIdentityModule],
  controllers: [ProbeController],
}

describe("the person of a request", () => {
  const tokens = new TestAccountTokens()
  let app: NestExpressApplication

  beforeAll(async () => {
    app = await createTestApp(metadata, { overrides: [tokens.override] })
  })

  const get = (path: string, authorization?: string) => {
    const sent = request(app.getHttpServer()).get(path)
    return authorization ? sent.set("Authorization", authorization) : sent
  }

  it("comes from the token", async () => {
    const { body } = await get(
      "/probe",
      tokens.header({ subject: "alice", sessionId: "s1" }),
    ).expect(200)

    expect(body).toEqual({
      issuer: TestAccountTokens.ISSUER,
      subject: "alice",
      sessionId: "s1",
      authorizedParty: "timecalendar-mobile",
    })
  })

  it("is never kept on the way", async () => {
    const { headers } = await get("/probe", tokens.header()).expect(200)
    expect(headers["cache-control"]).toBe("no-store")
  })

  it("may have no named session", async () => {
    const { body } = await get(
      "/probe",
      tokens.header({ claims: { sid: undefined } }),
    ).expect(200)

    expect(body.sessionId).toBeNull()
  })

  it.each([
    ["no token", undefined],
    ["another scheme", "Basic YTpi"],
    ["nonsense", "Bearer nonsense"],
    ["a token signed by somebody else", new TestAccountTokens().header()],
    ["an expired token", tokens.header({ claims: { exp: 1 } })],
  ])("is refused with %s", async (_name, authorization) => {
    const { body } = await get("/probe", authorization).expect(401)
    expect(body).toMatchObject({ statusCode: 401, code: "UNAUTHENTICATED" })
  })

  it.each([
    [400, "INVALID_REQUEST"],
    [413, "TOO_LARGE"],
    [429, "TOO_MANY_REQUESTS"],
  ])("gets an error of Nest in our shape: %s", async (status, code) => {
    const { body } = await get(`/probe/error/${status}`).expect(status)
    expect(body).toEqual({
      statusCode: status,
      code,
      message: expect.any(String),
    })
  })

  it("gets our shape for a wrong id in the address", async () => {
    const { body } = await get("/probe/id/nonsense").expect(400)
    expect(body.code).toBe("INVALID_REQUEST")
  })

  it("gets any other error unchanged", async () => {
    const { body } = await get("/probe/error/403").expect(403)
    expect(body.code).toBeUndefined()
  })
})

describe("a login server that does not answer", () => {
  it("gives a 503 without a code: the device keeps its session", async () => {
    const app = await createTestApp(metadata, {
      overrides: [
        {
          provide: AccountTokenVerifier,
          useValue: {
            verify: () =>
              Promise.reject(new ServiceUnavailableException("no keys")),
          },
        },
      ],
    })
    await request(app.getHttpServer()).get("/probe").expect(401)

    const { body } = await request(app.getHttpServer())
      .get("/probe")
      .set("Authorization", new TestAccountTokens().header())
      .expect(503)
    expect(body.code).toBeUndefined()
  })
})

describe("a deployed server", () => {
  it("accepts nobody, not even with a test token", async () => {
    const app = await createTestApp(metadata)

    const { body } = await request(app.getHttpServer())
      .get("/probe")
      .set("Authorization", new TestAccountTokens().header())
      .expect(401)

    expect(body.code).toBe("UNAUTHENTICATED")
    await expect(
      app.get(AccountTokenVerifier, { strict: false }).verify("anything"),
    ).resolves.toBeNull()
  })

  it("cannot sign a test token", () => {
    const worker = process.env.JEST_WORKER_ID
    delete process.env.JEST_WORKER_ID
    try {
      expect(() => new TestAccountTokens()).toThrow("only in tests")
    } finally {
      process.env.JEST_WORKER_ID = worker
    }
  })

  /** The sources that are not a test, by what they hold. */
  const findSources = (text: RegExp) => {
    const source = join(__dirname, "../../..")
    return readdirSync(source, { recursive: true, encoding: "utf8" })
      .filter((file) => file.endsWith(".ts"))
      .filter((file) => !/\.(test|spec|fixture)\.ts$/.test(file))
      .filter((file) => text.test(readFileSync(join(source, file), "utf8")))
      .sort()
  }

  it("has no source that uses the test tokens", () => {
    expect(findSources(/TestAccountTokens/)).toEqual([
      join("test-utils", "account", "deletion-app.ts"),
      join("test-utils", "account", "test-account-tokens.ts"),
    ])
    // Each helper built on them is named here, and only tests may use it.
    expect(findSources(/account\/deletion-app"/)).toEqual([
      join("test-utils", "support", "support-app.ts"),
    ])
    expect(findSources(/support\/support-app"/)).toEqual([])
  })
})
