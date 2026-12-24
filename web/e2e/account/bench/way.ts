import {
  createServer,
  type IncomingHttpHeaders,
  request as httpRequest,
} from "node:http"
import { listen } from "../../session/https"

// The way from the website and the phones to our server. A test reads what
// passed, and says what the network does to the next request.

export interface Passed {
  method: string
  path: string
  headers: IncomingHttpHeaders
  body: string
  /** Null when no answer came. */
  status: number | null
}

export type Incident =
  /** Our server does the work, and its answer never arrives. */
  | "answerLost"
  /** Our server hears nothing. */
  | "requestLost"
  /** The request waits here until `release`. */
  | "held"

interface Rule {
  route: string
  incident: Incident
  arrived: () => void
  released: Promise<void>
}

export async function startWay(serverPort: number) {
  const passed: Passed[] = []
  let rules: Rule[] = []
  let isOpen = true

  const server = createServer((request, response) => {
    const { method = "", url: path = "", headers } = request
    const run = async () => {
      const chunks: Buffer[] = []
      for await (const chunk of request) chunks.push(chunk as Buffer)
      const body = Buffer.concat(chunks)
      const one: Passed = {
        method,
        path,
        headers,
        body: body.toString(),
        status: null,
      }
      passed.push(one)
      const rule = rules.find(({ route }) => route === `${method} ${path}`)
      rules = rules.filter((other) => other !== rule)
      rule?.arrived()
      if (rule?.incident === "held") await rule.released
      if (!isOpen || rule?.incident === "requestLost")
        return void request.socket.destroy()
      const toServer = httpRequest(
        { host: "127.0.0.1", port: serverPort, method, path, headers },
        (answer) => {
          one.status = answer.statusCode ?? null
          if (rule?.incident === "answerLost") {
            answer.resume()
            answer.on("end", () => request.socket.destroy())
            return
          }
          response.writeHead(answer.statusCode ?? 502, answer.headers)
          answer.pipe(response)
        },
      )
      toServer.on("error", () => request.socket.destroy())
      toServer.end(body)
    }
    run().catch(() => request.socket.destroy())
  })
  const port = await listen(server)

  return {
    url: `http://127.0.0.1:${port}`,
    port,
    /** Every request, the oldest first. */
    passed: (route?: string): readonly Passed[] =>
      passed.filter(
        ({ method, path }) => !route || route === `${method} ${path}`,
      ),
    /** What happens to the next request of this route, like "POST /v1/sync". */
    next: (route: string, incident: Incident) => {
      let arrived = () => {}
      let release = () => {}
      const arrival = new Promise<void>((resolve) => (arrived = resolve))
      const released = new Promise<void>((resolve) => (release = resolve))
      rules.push({ route, incident, arrived, released })
      return { arrival, release }
    },
    /** No request reaches our server until `open`. */
    close: () => {
      isOpen = false
    },
    open: () => {
      isOpen = true
      rules = []
    },
    stop: () => {
      server.closeAllConnections()
      server.close()
    },
  }
}

export type Way = Awaited<ReturnType<typeof startWay>>
