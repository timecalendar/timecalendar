const add = jest.fn()
jest.mock("config/observability/meter", () => ({
  __esModule: true,
  default: {
    createCounter: (name: string) => ({
      add: (value: number, attributes: object) => add(name, value, attributes),
    }),
  },
}))

import { readFileSync } from "node:fs"
import dns from "node:dns"
import {
  createServer,
  IncomingMessage,
  Server,
  ServerResponse,
} from "node:http"
import { AddressInfo, Server as NetServer } from "node:net"
import { join } from "node:path"
import { createServer as createTlsServer } from "node:tls"
import { createGzip, gzipSync } from "node:zlib"
import { IcalFetcher } from "modules/fetch/fetchers/ical-fetcher"
import schoolStrategies from "modules/fetch/schools/schools"
import { FetchService } from "modules/fetch/services/fetch.service"
import { MAX_LINK_BYTES } from "modules/shared/http/public-http-adapter"

const ICAL = readFileSync(join(__dirname, "__tests__/ical.ics"), "utf-8")
const REFUSED_MESSAGE =
  "Failed to request the API: The address cannot be reached"

type Handler = (request: IncomingMessage, response: ServerResponse) => void

const listen = async (server: NetServer) => {
  await new Promise<void>((resolve) =>
    server.listen(0, "127.0.0.1", () => resolve()),
  )
  return (server.address() as AddressInfo).port
}

describe("IcalFetcher with a local server", () => {
  const nodeEnv = process.env.NODE_ENV
  let handler: Handler
  let hits: { url?: string; host?: string }[]
  let server: Server
  let port: number

  beforeAll(async () => {
    server = createServer((request, response) => {
      hits.push({ url: request.url, host: request.headers.host })
      handler(request, response)
    })
    port = await listen(server)
  })

  beforeEach(() => {
    hits = []
    handler = (_request, response) => response.end(ICAL)
  })

  afterEach(() => {
    process.env.NODE_ENV = nodeEnv
    jest.restoreAllMocks()
  })

  afterAll(async () => {
    server.closeAllConnections()
    await new Promise((resolve) => server.close(resolve))
  })

  const fetchLink = (url: string) =>
    new IcalFetcher({ withRetries: true }).fetch(url)

  const redirectTo = (location: string): Handler => {
    return (_request, response) => {
      response.writeHead(302, { location }).end()
    }
  }

  // Each call answers the next set of addresses, then keeps the last one.
  const mockDns = (...answers: string[][]) =>
    jest.spyOn(dns, "lookup").mockImplementation(((
      _name: string,
      _options: object,
      callback: (error: null, addresses: dns.LookupAddress[]) => void,
    ) => {
      const answer = answers.length > 1 ? answers.shift()! : answers[0]
      callback(
        null,
        answer.map((address) => ({
          address,
          family: address.includes(":") ? 6 : 4,
        })),
      )
    }) as never)

  const expectRefusal = async (url: string, reason: string) => {
    const failure = await fetchLink(url).catch((error) => error)
    expect(failure).toMatchObject({
      classification: "refused",
      disposition: "terminal",
      status: 400,
      message: REFUSED_MESSAGE,
    })
    expect(add.mock.calls).toEqual([
      ["calendar_link_refused_total", 1, { reason }],
    ])
  }

  it("imports a loopback link in the test environment", async () => {
    await expect(
      fetchLink(`http://127.0.0.1:${port}/import.ics`),
    ).resolves.toHaveLength(1)
    expect(add).not.toHaveBeenCalled()
  })

  it.each([
    "127.0.0.1",
    "127.1",
    "2130706433",
    "0x7f.0.0.1",
    "0177.0.0.1",
    "127.0.0.1.",
    "１２７.０.０.１",
    "school.example@127.0.0.1",
    "user:password@127.0.0.1",
    "localhost",
    "[::ffff:127.0.0.1]",
    "[::ffff:7f00:1]",
    "[::1]",
  ])("refuses http://%s in production", async (host) => {
    process.env.NODE_ENV = "production"
    await expectRefusal(`http://${host}:${port}/import.ics`, "loopback")
    expect(hits).toEqual([])
  })

  it.each([
    ["http://10.0.0.1/a.ics", "private"],
    ["https://10.0.0.1/a.ics", "private"],
    ["http://169.254.169.254/metadata/v1.json", "link_local"],
    ["http://[fd00::1]/a.ics", "private"],
    ["http://0.0.0.0/a.ics", "reserved"],
  ])("refuses the private address in %s", expectRefusal)

  it.each([
    ["one private address", ["10.0.0.8"], "private"],
    ["a public and a private address", ["1.1.1.1", "10.0.0.8"], "private"],
    ["an IPv6 loopback address in production", ["::1"], "loopback"],
  ])("refuses a name that resolves to %s", async (_, addresses, reason) => {
    process.env.NODE_ENV = "production"
    mockDns(addresses)
    await expectRefusal(`http://school.example:${port}/a.ics`, reason)
    expect(hits).toEqual([])
  })

  it("says the same thing for a name that does not exist", async () => {
    jest.spyOn(dns, "lookup").mockImplementation(((
      name: string,
      _options: object,
      callback: (error: Error) => void,
    ) =>
      callback(
        Object.assign(new Error(`getaddrinfo ENOTFOUND ${name}`), {
          code: "ENOTFOUND",
        }),
      )) as never)
    await expect(fetchLink("http://missing.example/a.ics")).rejects.toThrow(
      REFUSED_MESSAGE,
    )
    expect(add).not.toHaveBeenCalled()
  })

  it("refuses a redirect to a private address", async () => {
    handler = redirectTo("http://10.0.0.1/a.ics")
    await expectRefusal(`http://127.0.0.1:${port}/`, "private")
    expect(hits).toHaveLength(1)
  })

  it("refuses a redirect to a name that resolves to a private address", async () => {
    mockDns(["10.0.0.8"])
    handler = redirectTo("http://intranet.example/a.ics")
    await expectRefusal(`http://127.0.0.1:${port}/`, "private")
    expect(hits).toHaveLength(1)
  })

  it("connects to the address it checked when the name changes afterwards", async () => {
    const lookup = mockDns(["127.0.0.1"], ["10.0.0.8"])
    await expect(
      fetchLink(`http://school.example:${port}/a.ics`),
    ).resolves.toHaveLength(1)
    expect(lookup).toHaveBeenCalledTimes(1)
    expect(hits).toEqual([{ url: "/a.ics", host: `school.example:${port}` }])
  })

  it("checks the name again when a redirect uses it again", async () => {
    mockDns(["127.0.0.1"], ["10.0.0.8"])
    handler = redirectTo("/again.ics")
    await expectRefusal(`http://school.example:${port}/a.ics`, "private")
    expect(hits).toHaveLength(1)
  })

  it.each(["ftp://school.example/a.ics", "file:///etc/hosts"])(
    "refuses a redirect to %s",
    async (location) => {
      handler = redirectTo(location)
      await expectRefusal(`http://127.0.0.1:${port}/`, "unsupported_scheme")
    },
  )

  const redirectChain =
    (count: number): Handler =>
    (request, response) => {
      const step = Number(request.url!.slice(1))
      if (step < count) redirectTo(`/${step + 1}`)(request, response)
      else response.end(ICAL)
    }

  it("follows 5 redirects", async () => {
    handler = redirectChain(5)
    await expect(fetchLink(`http://127.0.0.1:${port}/0`)).resolves.toHaveLength(
      1,
    )
  })

  it("refuses 6 redirects", async () => {
    handler = redirectChain(6)
    await expectRefusal(`http://127.0.0.1:${port}/0`, "too_many_redirects")
    expect(hits).toHaveLength(6)
  })

  const endless = (output: NodeJS.WritableStream) => {
    const chunk = Buffer.alloc(256 * 1024, "x")
    const write = () => {
      while (output.write(chunk));
    }
    output.on("drain", write)
    write()
  }

  it("stops reading an endless file", async () => {
    let sent = 0
    handler = (_request, response) => {
      response.on("close", () => {
        sent = response.socket?.bytesWritten ?? 0
        response.removeAllListeners("drain")
      })
      endless(response)
    }
    await expectRefusal(`http://127.0.0.1:${port}/`, "too_large")
    expect(sent).toBeLessThan(4 * MAX_LINK_BYTES)
  })

  it("stops reading an endless compressed file", async () => {
    handler = (_request, response) => {
      response.writeHead(200, { "content-encoding": "gzip" })
      const gzip = createGzip()
      response.on("close", () => gzip.removeAllListeners("drain"))
      gzip.pipe(response)
      endless(gzip)
    }
    await expectRefusal(`http://127.0.0.1:${port}/`, "too_large")
  })

  it("measures a compressed file after decompression", async () => {
    const body = gzipSync(Buffer.alloc(MAX_LINK_BYTES + 1, "x"))
    expect(body.length).toBeLessThan(100_000)
    handler = (_request, response) => {
      response.writeHead(200, { "content-encoding": "gzip" }).end(body)
    }
    await expectRefusal(`http://127.0.0.1:${port}/`, "too_large")
  })

  it("ignores a proxy set in the environment", async () => {
    const saved = { ...process.env }
    // The name only resolves for us: a proxy would have received the request.
    mockDns(["10.0.0.8"])
    process.env.HTTP_PROXY = process.env.http_proxy = `http://127.0.0.1:${port}`
    process.env.NO_PROXY = process.env.no_proxy = ""
    try {
      await expectRefusal("http://school.example/a.ics", "private")
      expect(hits).toEqual([])
    } finally {
      process.env = saved
    }
  })

  it("asks for the certificate of the name, not of the address", async () => {
    mockDns(["127.0.0.1"])
    const names: string[] = []
    const tlsServer = createTlsServer({
      SNICallback: (name, callback) => {
        names.push(name)
        callback(new Error("no certificate"))
      },
    })
    tlsServer.on("tlsClientError", () => undefined)
    const tlsPort = await listen(tlsServer)
    await expect(
      fetchLink(`https://school.example:${tlsPort}/a.ics`),
    ).rejects.toThrow()
    expect(new Set(names)).toEqual(new Set(["school.example"]))
    await new Promise((resolve) => tlsServer.close(resolve))
  })

  it("checks the address of the relay like any other", async () => {
    mockDns(["10.0.0.8"])
    const failure = await new IcalFetcher({
      relay: {
        host: "calendar.example.edu",
        path: "/cal.jsp",
        origin: "https://relay.example.com",
        clientId: "id",
        clientSecret: "secret",
      },
    })
      .fetch("https://calendar.example.edu/cal.jsp")
      .catch((error) => error)
    expect(failure).toMatchObject({ classification: "refused" })
  })

  it("counts a scheme refused before any request", async () => {
    await expect(
      new FetchService(schoolStrategies).fetchEvents(
        { url: "ftp://school.example/a.ics" },
        null,
      ),
    ).rejects.toThrow("Unsupported calendar URL")
    expect(add.mock.calls).toEqual([
      ["calendar_link_refused_total", 1, { reason: "unsupported_scheme" }],
    ])
  })
})
