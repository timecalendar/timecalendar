import { SharedDatabaseModule } from "@lyrolab/nest-shared/database"
import { mkdirSync, writeFileSync } from "fs"
import { createServer, IncomingMessage } from "http"
import { readAnswer, Recording, sendRaw } from "installed-versions/exchange"
import {
  recordingsFolder,
  refuseToRecordAgain,
} from "installed-versions/recordings"
import { openWorld } from "installed-versions/world"
import { AddressInfo } from "net"
import { join } from "path"

/**
 * `npm run record:installed-version`. It runs under Jest because the server over
 * the invented data needs the test database, but it is not a test: the normal
 * run does not match this file name. See server/README.md.
 *
 * It listens between an app's own client and the server. The client first says
 * the name of the next recording with `POST /__record/<name>`, then sends its
 * request. `POST /__done` ends the recording.
 */
const VERSION = process.env.INSTALLED_VERSION
const PORT = Number(process.env.RECORD_PORT ?? 4010)
const LONGEST_RECORDING_MS = 60 * 60 * 1000

/** Enough to see each field, and short enough to read. */
const LONGEST_LIST = 3

/** What the network layer adds, which says nothing about the app. */
const HEADERS_LEFT_OUT = [
  "accept-language",
  "connection",
  "content-length",
  "host",
  "sec-fetch-mode",
]
/** Node sends the requests of the phone: its name is not the name of a phone. */
const NODE = "node"

const shorten = (value: unknown): unknown => {
  if (Array.isArray(value)) return value.slice(0, LONGEST_LIST).map(shorten)
  if (typeof value !== "object" || value === null) return value
  return Object.fromEntries(
    Object.entries(value).map(([name, child]) => [name, shorten(child)]),
  )
}

const bytesOf = async (message: IncomingMessage) => {
  const chunks: Buffer[] = []
  for await (const chunk of message) chunks.push(chunk as Buffer)
  return Buffer.concat(chunks)
}

const headersOf = ({ headers }: IncomingMessage) =>
  Object.fromEntries(
    Object.entries(headers).flatMap(([name, value]) =>
      typeof value !== "string" ||
      HEADERS_LEFT_OUT.includes(name) ||
      (name === "user-agent" && value === NODE)
        ? []
        : [[name, value]],
    ),
  )

it(
  "records",
  async () => {
    if (!VERSION || !/^[\w.-]+$/.test(VERSION))
      throw new Error("Set INSTALLED_VERSION, for example phone-4.1.0")
    refuseToRecordAgain(VERSION, process.env.RECORD_AGAIN)
    const folder = recordingsFolder(VERSION)
    mkdirSync(folder, { recursive: true })
    const world = await openWorld()

    let next: string | undefined
    await new Promise<void>((resolve, reject) => {
      const answerTo = async (message: IncomingMessage) => {
        const path = message.url ?? "/"
        const method = message.method ?? "GET"
        const body = await bytesOf(message)

        if (path === "/__done") {
          resolve()
          return { status: 204, headers: {}, body: Buffer.alloc(0) }
        }
        if (path.startsWith("/__record/")) {
          next = path.slice("/__record/".length)
          await SharedDatabaseModule.clearTestDatabase()
          await world.seed()
          return { status: 204, headers: {}, body: Buffer.alloc(0) }
        }

        const answer = await sendRaw(
          world.url,
          { method, path, headers: headersOf(message) },
          body,
        )
        // A client may need an answer to build the request it came for.
        if (next === undefined) return answer
        const read = readAnswer(answer.status, answer.headers, answer.body)
        const recording: Recording = {
          request: {
            method,
            path,
            headers: headersOf(message),
            ...(body.length > 0
              ? { body: JSON.parse(body.toString("utf8")) as unknown }
              : {}),
          },
          answer: {
            ...read,
            ...("body" in read ? { body: shorten(read.body) } : {}),
          },
        }
        writeFileSync(
          join(folder, `${next}.json`),
          `${JSON.stringify(recording, null, 2)}\n`,
        )
        next = undefined
        return answer
      }

      const server = createServer((message, response) => {
        answerTo(message).then(
          ({ status, headers, body }) => {
            response.writeHead(status, headers)
            response.end(body)
          },
          (error: Error) => {
            response.writeHead(500)
            response.end(error.message)
            reject(error)
          },
        )
      })
      server.on("error", reject)
      server.listen(PORT, "0.0.0.0", () => {
        const { port } = server.address() as AddressInfo
        process.stdout.write(
          `Ready to record ${VERSION} on http://localhost:${port}\n`,
        )
      })
      server.unref()
    })
  },
  LONGEST_RECORDING_MS,
)
