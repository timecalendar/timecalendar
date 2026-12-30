import { fork } from "node:child_process"
import { join } from "node:path"
import { SpanKind } from "@opentelemetry/api"
import { cleanPaths } from "./clean-paths"

// The fixture compiles a part of the server in a process of its own.
jest.setTimeout(60_000)

const ID = "3e5b9d10-1111-4222-8333-444455556666"

type Proof = {
  error?: string
  statuses: number[]
  spans: {
    name: string
    kind: SpanKind
    scope: string
    attributes: Record<string, unknown>
  }[]
}

const runFixture = () =>
  new Promise<Proof>((resolve, reject) => {
    const child = fork(join(__dirname, "account-telemetry.fixture.ts"), [], {
      cwd: process.cwd(),
      env: {
        ...process.env,
        ACCOUNT_FIXTURE_ID: ID,
        TS_NODE_TRANSPILE_ONLY: "true",
        OTEL_ENABLED: "false",
        // Both the names of today and the coming ones.
        OTEL_SEMCONV_STABILITY_OPT_IN: "http/dup",
      },
      execArgv: [
        "--require",
        "ts-node/register",
        "--require",
        "tsconfig-paths/register",
      ],
      silent: true,
    })
    let stderr = ""
    let proof: Proof | undefined
    child.stderr?.on("data", (chunk: Buffer) => {
      stderr += chunk.toString()
    })
    child.once("message", (message: Proof) => {
      proof = message
    })
    child.once("error", reject)
    child.once("exit", (code) => {
      if (proof?.error) return reject(new Error(proof.error))
      if (!proof || code !== 0)
        return reject(new Error(`The fixture exited ${code}: ${stderr}`))
      resolve(proof)
    })
  })

describe("the traces of GET /v1/closed-accounts/{id}", () => {
  let proof: Proof

  beforeAll(async () => {
    proof = await runFixture()
  })

  const valuesOf = (scope: string, name: string) =>
    proof.spans
      .filter((span) => span.scope.endsWith(scope))
      .map(({ attributes }) => attributes[name])

  it("never hold the id, in any span", () => {
    expect(proof.statuses).toEqual([200, 200, 404])
    expect(JSON.stringify(proof.spans)).not.toContain(ID)
  })

  it.each([
    ["http.url", /^http:\/\/127\.0\.0\.1:\d+\/v1\/closed-accounts\/\{id\}$/],
    ["http.target", /^\/v1\/closed-accounts\/\{id\}$/],
    ["url.path", /^\/v1\/closed-accounts\/\{id\}$/],
  ])("name the route in the %s of the server", (name, route) => {
    expect(valuesOf("instrumentation-http", name)).toContainEqual(
      expect.stringMatching(route),
    )
  })

  it("does not emit redundant NestJS or Express router middleware spans", () => {
    const scopes = new Set(proof.spans.map(({ scope }) => scope))
    expect(scopes.has("@opentelemetry/instrumentation-nestjs-core")).toBe(false)
    expect(scopes.has("@opentelemetry/instrumentation-router")).toBe(false)
  })

  it("tell which route answered, and nothing of an unknown address", () => {
    const served = proof.spans.filter(({ kind }) => kind === SpanKind.SERVER)
    expect(
      served.map(({ name, attributes }) => [name, attributes["http.route"]]),
    ).toEqual([
      ["GET /v1/closed-accounts/:id", "/v1/closed-accounts/:id"],
      ["GET /v1/closed-accounts/:id", "/v1/closed-accounts/:id"],
      ["GET", undefined],
    ])
  })

  it("keep the address of every other request", () => {
    expect(valuesOf("instrumentation-http", "http.target")).toContain(
      "/v1/unknown",
    )
  })
})

describe("cleanPaths", () => {
  it("changes only what holds the id of an account", () => {
    expect(
      cleanPaths({
        "http.target": `/v1/closed-accounts/${ID}?from=mail`,
        "http.url": `https://api.example.test/v1/calendars/${ID}`,
        "http.route": "/v1/closed-accounts/:id",
        "http.status_code": 503,
      }),
    ).toEqual({ "http.target": "/v1/closed-accounts/{id}?from=mail" })
  })
})
