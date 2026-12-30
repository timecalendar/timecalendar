import { execFileSync } from "node:child_process"
import dns from "node:dns"
import { mkdtempSync, readFileSync, rmSync } from "node:fs"
import { RequestListener } from "node:http"
import https from "node:https"
import { AddressInfo, createServer, Server, Socket } from "node:net"
import { tmpdir } from "node:os"
import { join } from "node:path"
import tls from "node:tls"
import axios, { AxiosRequestConfig } from "axios"
import { MAX_CONNECTIONS } from "modules/shared/http/first-connection"
import {
  destroyPublicHttpPool,
  publicHttpAdapter,
} from "modules/shared/http/public-http-adapter"

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

/** What a path does with the nth connection it carries. */
type Path = "good" | "blocked" | ((socket: Socket) => void)

describe("connections to a school over paths that can be blocked", () => {
  const directory = mkdtempSync(join(tmpdir(), "first-connection-"))
  let school: https.Server
  let network: Server
  let port: number
  let paths: Path[]
  let sockets: Socket[]
  let requests: number
  let answer: RequestListener

  beforeAll(async () => {
    execFileSync(
      "openssl",
      [
        ..."req -x509 -newkey ec -pkeyopt ec_paramgen_curve:prime256v1".split(
          " ",
        ),
        ..."-nodes -days 2 -keyout key.pem -out cert.pem".split(" "),
        ..."-subj /CN=school -addext".split(" "),
        "subjectAltName=DNS:localhost,DNS:new.localhost",
      ],
      { cwd: directory, stdio: "pipe" },
    )
    const read = (file: string) => readFileSync(join(directory, file), "utf-8")
    jest.spyOn(tls, "getCACertificates").mockReturnValue([read("cert.pem")])
    school = https.createServer(
      { key: read("key.pem"), cert: read("cert.pem") },
      (request, response) => {
        requests++
        answer(request, response)
      },
    )
    network = createServer((socket) => {
      socket.on("error", () => undefined)
      const path = paths[sockets.push(socket) - 1] ?? paths[paths.length - 1]
      if (path === "good") school.emit("connection", socket)
      // Reads the first message and never answers it.
      else if (path === "blocked") socket.resume()
      else path?.(socket)
    })
    await new Promise<void>((resolve) =>
      network.listen(0, "127.0.0.1", () => resolve()),
    )
    port = (network.address() as AddressInfo).port
  })

  beforeEach(() => {
    sockets = []
    requests = 0
    answer = (_request, response) => response.end("calendar")
  })

  afterAll(async () => {
    jest.restoreAllMocks()
    rmSync(directory, { recursive: true, force: true })
    sockets.forEach((socket) => socket.destroy())
    await new Promise((resolve) => network.close(resolve))
  })

  const read = (config: AxiosRequestConfig = {}, host = "localhost") =>
    axios
      .get<string>(`https://${host}:${port}/`, {
        adapter: publicHttpAdapter,
        timeout: 5_000,
        ...config,
      })
      .then(
        ({ data }) => data,
        (error: { code?: string }) => error.code,
      )

  const expectAllClosed = async () => {
    for (let i = 0; i < 100 && sockets.some(({ closed }) => !closed); i++)
      await wait(20)
    expect(sockets.filter(({ closed }) => !closed)).toHaveLength(0)
  }

  it("opens one connection when the path is good", async () => {
    paths = ["good"]
    expect(await read()).toBe("calendar")
    await wait(1_000)
    expect(sockets).toHaveLength(1)
  })

  it("opens others until one is on a good path, and asks once", async () => {
    paths = ["blocked", "blocked", "good"]
    expect(await read()).toBe("calendar")
    expect(sockets).toHaveLength(3)
    expect(requests).toBe(1)
    // Both blocked sockets close immediately; the winning socket stays pooled
    // for keep-alive reuse until the pool is destroyed.
    const blocked = sockets.slice(0, 2)
    for (let i = 0; i < 100 && blocked.some(({ closed }) => !closed); i++)
      await wait(20)
    expect(blocked.filter(({ closed }) => !closed)).toHaveLength(0)
    destroyPublicHttpPool()
    await expectAllClosed()
  })

  it("tells that a certificate is refused, also with an IP address", async () => {
    // The certificate has no such name.
    paths = ["blocked", "good"]
    expect(await read({}, "127.0.0.1")).toBe("ERR_TLS_CERT_ALTNAME_INVALID")
    await expectAllClosed()
    expect(sockets).toHaveLength(2)
  })

  it("stops at the time limit, after a few connections", async () => {
    paths = ["blocked"]
    expect(await read({ timeout: 3_600 })).toBe("ECONNABORTED")
    await expectAllClosed()
    expect(sockets).toHaveLength(MAX_CONNECTIONS)
  })

  it("counts the connection and the wait for an answer together", async () => {
    paths = ["blocked", "blocked", "good"]
    answer = () => undefined
    const startedAt = performance.now()
    expect(await read({ timeout: 3_000 })).toBe("ECONNABORTED")
    // Counted from the connection only, it would be 4,600 at least.
    expect(performance.now() - startedAt).toBeLessThan(4_000)
    expect(requests).toBe(1)
  })

  it("lets a long file finish once it comes", async () => {
    paths = ["good"]
    answer = (_request, response) => {
      const parts = ["cal", "en", "dar"]
      const send = () => {
        response.write(parts.shift())
        if (parts.length === 0) response.end()
        else setTimeout(send, 700)
      }
      send()
    }
    expect(await read({ timeout: 1_000 })).toBe("calendar")
  })

  it("opens nothing more after the limit, also for a redirect", async () => {
    paths = ["good", "blocked"]
    answer = (_request, response) =>
      response.writeHead(302, { location: "/again" }).end()
    expect(await read({ timeout: 700 })).toBe("ECONNABORTED")
    await expectAllClosed()
    await wait(1_000)
    expect(sockets).toHaveLength(2)
  })

  it("waits for the connection under way when another one breaks", async () => {
    paths = [
      (socket) => setTimeout(() => socket.destroy(), 900),
      (socket) => setTimeout(() => school.emit("connection", socket), 600),
    ]
    expect(await read()).toBe("calendar")
    expect(sockets).toHaveLength(2)
  })

  it("closes everything when the caller stops", async () => {
    const caller = new AbortController()
    paths = [
      "blocked",
      (socket) => {
        socket.resume()
        caller.abort()
      },
    ]
    expect(await read({ signal: caller.signal })).toBe("ERR_CANCELED")
    await expectAllClosed()
    await wait(1_000)
    expect(sockets).toHaveLength(2)
  })

  it("asks no name again when the caller stops", async () => {
    const caller = new AbortController()
    const lookup = jest.spyOn(dns, "lookup").mockImplementation(() => undefined)
    setTimeout(() => caller.abort(), 200)
    const config = { signal: caller.signal }
    expect(await read(config, "never.localhost")).toBe("ERR_CANCELED")
    await wait(700)
    expect(lookup).toHaveBeenCalledTimes(1)
    lookup.mockRestore()
  })

  it("does not connect twice because the name server is slow", async () => {
    paths = ["good"]
    const lookup = jest.spyOn(dns, "lookup").mockImplementation(((
      _name: string,
      _options: object,
      callback: (error: null, addresses: dns.LookupAddress[]) => void,
    ) => {
      setTimeout(
        () => callback(null, [{ address: "127.0.0.1", family: 4 }]),
        1_200,
      )
    }) as never)
    expect(await read({}, "new.localhost")).toBe("calendar")
    await wait(1_000)
    expect(sockets).toHaveLength(1)
    lookup.mockRestore()
  })
})
