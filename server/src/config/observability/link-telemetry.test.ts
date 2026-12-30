import { fork } from "node:child_process"
import http from "node:http"
import { AddressInfo } from "node:net"
import { join } from "node:path"
import { buildE2eIcalFixture } from "e2e/e2e-ical-fixture.controller"

// The fixture compiles a good part of the server in a process of its own.
jest.setTimeout(60_000)

type SerializedSpan = {
  name: string
  scope: string
  attributes: Record<string, unknown>
  spanId: string
  parentSpanId?: string
}

type LinkTelemetryProof = {
  error?: string
  results: { url: string; outcome: string; spans: SerializedSpan[] }[]
  control: SerializedSpan[]
  counters: Record<string, { attributes: object; value: number }[]>
}

const DNS = "@opentelemetry/instrumentation-dns"
const HTTP = "@opentelemetry/instrumentation-http"

const runLinkTelemetryProof = (port: number) =>
  new Promise<LinkTelemetryProof>((resolve, reject) => {
    const child = fork(join(__dirname, "link-telemetry.fixture.ts"), [], {
      cwd: process.cwd(),
      env: {
        ...process.env,
        LINK_FIXTURE_PORT: String(port),
        TS_NODE_TRANSPILE_ONLY: "true",
        OTEL_ENABLED: "false",
        OTEL_LOGS_EXPORTER: "none",
        OTEL_METRICS_EXPORTER: "none",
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
    let result: LinkTelemetryProof | undefined
    child.stderr?.on("data", (chunk: Buffer) => {
      stderr += chunk.toString()
    })
    child.once("message", (message: LinkTelemetryProof) => {
      result = message
    })
    child.once("error", reject)
    child.once("exit", (code) => {
      if (result?.error) return reject(new Error(result.error))
      if (!result || code !== 0)
        return reject(
          new Error(`Link telemetry fixture exited ${code}: ${stderr}`),
        )
      resolve(result)
    })
  })

describe("telemetry of a student's link", () => {
  const requests: { host: string; traceparent: unknown }[] = []
  const traceHeadersOf = (host: string) =>
    requests
      .filter((request) => request.host === host)
      .map(({ traceparent }) => traceparent)
  const server = http.createServer((request, response) => {
    requests.push({
      host: request.headers.host!.split(":")[0],
      traceparent: request.headers.traceparent,
    })
    if (request.url === "/redirect.ics")
      return response.writeHead(302, { location: "/direct.ics" }).end()
    response.end(buildE2eIcalFixture())
  })
  let proof: LinkTelemetryProof

  beforeAll(async () => {
    await new Promise<void>((resolve) =>
      server.listen(0, "127.0.0.1", () => resolve()),
    )
    proof = await runLinkTelemetryProof((server.address() as AddressInfo).port)
  })

  afterAll(() => new Promise((resolve) => server.close(resolve)))

  it("goes through each kind of link", () => {
    expect(proof.results.map(({ outcome }) => outcome)).toEqual([
      "success",
      "success",
      // The connection to a closed port fails: most systems refuse it, some
      // let it time out.
      expect.stringMatching(/^(connection_refused|timeout)$/),
      "refused",
      "refused",
      "dns_permanent",
      undefined,
    ])
  })

  it("holds no host and no address in any span", () => {
    for (const { spans } of proof.results)
      expect(JSON.stringify(spans)).not.toMatch(
        /accepted|refused\.example|missing|SECRETCODE|127\.0\.0\.1|10\.20\.30\.40/,
      )
  })

  it("keeps the calendar spans and their parents", () => {
    for (const { outcome, spans } of proof.results) {
      const byName = (name: string) => spans.find((span) => span.name === name)
      const sync = byName("calendar.sync")!
      expect(sync.parentSpanId).toBe(byName("caller")!.spanId)
      expect(sync.attributes["upstream.domain"]).toMatch(/^(custom|invalid)$/)
      if (outcome === "success")
        expect(byName("calendar_sync.diff_persist")!.parentSpanId).toBe(
          sync.spanId,
        )
      else expect(sync.attributes).toHaveProperty(["error.type"])
    }
  })

  it("keeps counting outcomes and refusals", () => {
    const outcomes = proof.counters.calendar_sync_fetch_outcome_total.map(
      ({ attributes, value }) => [
        (attributes as { classification: string }).classification,
        value,
      ],
    )
    expect(Object.fromEntries(outcomes)).toEqual({
      success: 2,
      refused: 2,
      dns_permanent: 1,
      // The closed port: refused, or timed out.
      [proof.results[2].outcome]: 1,
      // The login code.
      unknown: 1,
    })
    expect(proof.counters.calendar_link_refused_total).toEqual([
      { attributes: { reason: "private" }, value: 2 },
      { attributes: { reason: "login_code" }, value: 1 },
    ])
  })

  it("keeps the automatic HTTP spans of every other request and omits DNS spans", () => {
    const scopes = proof.control.map(({ scope }) => scope)
    expect(scopes).toEqual(expect.arrayContaining([HTTP]))
    expect(scopes).not.toContain(DNS)
    // The trace context goes with them, and never to the host of a link.
    expect(traceHeadersOf("127.0.0.1")).toEqual([expect.any(String)])
    // One direct link, then the two hops of the redirect.
    expect(traceHeadersOf("accepted.example")).toEqual([
      undefined,
      undefined,
      undefined,
    ])
  })
})
