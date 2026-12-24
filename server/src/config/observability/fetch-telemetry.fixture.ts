import type { Server } from "node:net"
import { NodeSDK } from "@opentelemetry/sdk-node"
import {
  InMemorySpanExporter,
  SimpleSpanProcessor,
} from "@opentelemetry/sdk-trace-base"
import { createNodeInstrumentations } from "./instrumentations"

const SYNTHETIC_BOARD_ID = "0b3c4f1e-8f2a-4c55-9d1e-6a7b8c9d0e1f"
const SYNTHETIC_TOKEN = "synthetic-webhook-token-never-export"

const listen = (server: Server) =>
  new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve))

const close = (server: Server) =>
  new Promise<void>((resolve, reject) =>
    server.close((error) => (error ? reject(error) : resolve())),
  )

const portOf = (server: Server) => {
  const address = server.address()
  if (!address || typeof address === "string") {
    throw new Error("Synthetic server did not bind a TCP port")
  }
  return address.port
}

async function run() {
  const exporter = new InMemorySpanExporter()
  const sdk = new NodeSDK({
    spanProcessors: [new SimpleSpanProcessor(exporter)],
    instrumentations: createNodeInstrumentations(),
  })
  sdk.start()

  const net = await import("node:net")
  const { FeedbackWebhookClient } =
    await import("modules/contact/clients/feedback-webhook.client")

  // A raw socket stands in for the feedback tool, so the only HTTP span is the client one.
  const toolServer = net.createServer((socket) => {
    socket.once("data", () => {
      socket.end(
        'HTTP/1.1 202 Accepted\r\nContent-Type: application/json\r\nContent-Length: 11\r\nConnection: close\r\n\r\n{"id":"f1"}',
      )
    })
  })
  await listen(toolServer)

  await new FeedbackWebhookClient({
    webhookUrl: `http://127.0.0.1:${portOf(toolServer)}/api/hooks/boards/${SYNTHETIC_BOARD_ID}/feedback/${SYNTHETIC_TOKEN}`,
  }).send({
    message: "Synthetic feedback",
    email: "student@example.test",
    name: "Student",
    data: {},
  })
  await new Promise((resolve) => setTimeout(resolve, 100))

  const spans = exporter.getFinishedSpans().map((span) => ({
    name: span.name,
    kind: span.kind,
    scope: span.instrumentationScope.name,
    attributes: span.attributes,
  }))

  await close(toolServer)
  process.send?.({ spans })
  await sdk.shutdown()
}

run().catch((error) => {
  process.send?.({
    error:
      error instanceof Error ? (error.stack ?? error.message) : String(error),
  })
})
