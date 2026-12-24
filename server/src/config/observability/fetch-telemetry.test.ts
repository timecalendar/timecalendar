import { fork } from "node:child_process"
import { join } from "node:path"
import { SpanKind } from "@opentelemetry/api"
import { sanitizedOutgoingFetchAttributes } from "./instrumentations"

type SerializedSpan = {
  name: string
  kind: SpanKind
  scope: string
  attributes: Record<string, unknown>
}

type FetchTelemetryProof = {
  error?: string
  spans: SerializedSpan[]
}

const runFetchTelemetryProof = () =>
  new Promise<FetchTelemetryProof>((resolve, reject) => {
    const child = fork(join(__dirname, "fetch-telemetry.fixture.ts"), [], {
      cwd: process.cwd(),
      env: {
        ...process.env,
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
    let result: FetchTelemetryProof | undefined
    child.stderr?.on("data", (chunk: Buffer) => {
      stderr += chunk.toString()
    })
    child.once("message", (message: FetchTelemetryProof) => {
      result = message
    })
    child.once("error", reject)
    child.once("exit", (code) => {
      if (result?.error) return reject(new Error(result.error))
      if (!result || code !== 0) {
        return reject(
          new Error(
            `Fetch telemetry fixture exited ${code ?? "without a code"}: ${stderr}`,
          ),
        )
      }
      resolve(result)
    })
  })

describe("outgoing fetch span sanitization", () => {
  it.each([
    ["https://ade.ensea.fr", "https://ensea.fr/", "ensea.fr"],
    ["https://feedback.example.test:8443", "https://custom/", "custom"],
    ["not a url", "https://invalid/", "invalid"],
  ])(
    "bounds the URL of a fetch to %s to its upstream",
    (origin, url, upstream) => {
      expect(sanitizedOutgoingFetchAttributes({ origin })).toMatchObject({
        "url.full": url,
        "url.path": "/",
        "url.query": "",
        "server.address": upstream,
        "user_agent.original": "[redacted]",
      })
    },
  )

  it("exports the feedback webhook request with production instrumentation and no token, board or path", async () => {
    const proof = await runFetchTelemetryProof()

    const client = proof.spans.filter(
      (span) =>
        span.kind === SpanKind.CLIENT &&
        span.scope === "@opentelemetry/instrumentation-undici",
    )
    expect(client).toHaveLength(1)
    expect(client[0].attributes).toMatchObject({
      "http.request.method": "POST",
      "http.response.status_code": 202,
      "url.full": "http://invalid/",
      "url.path": "/",
      "url.query": "",
      "server.address": "invalid",
      "network.peer.address": "[redacted]",
    })
    expect(JSON.stringify(proof.spans)).not.toMatch(
      /synthetic-webhook-token|0b3c4f1e|hooks\/boards|feedback\/|127\.0\.0\.1|example\.test|Synthetic feedback/,
    )
  }, 20_000)
})
