import { execFileSync } from "node:child_process"
import dns from "node:dns"
import { mkdtempSync, readFileSync, rmSync } from "node:fs"
import https from "node:https"
import { AddressInfo, createServer, Server, Socket } from "node:net"
import { tmpdir } from "node:os"
import { join } from "node:path"
import tls from "node:tls"
import axios, { AxiosRequestConfig } from "axios"
import { MAX_CONNECTIONS } from "modules/shared/http/first-connection"
import { publicHttpAdapter } from "modules/shared/http/public-http-adapter"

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

  beforeAll(async () => {
    execFileSync(
      "openssl",
      [
        ..."req -x509 -newkey ec -pkeyopt ec_paramgen_curve:prime256v1".split(
          " ",
        ),
        ..."-nodes -days 2 -keyout key.pem -out cert.pem".split(" "),
        ..."-subj /CN=school -addext subjectAltName=DNS:localhost".split(" "),
      ],
      { cwd: directory, stdio: "pipe" },
    )
    const read = (file: string) => readFileSync(join(directory, file), "utf-8")
    jest.spyOn(tls, "getCACertificates").mockReturnValue([read("cert.pem")])
    school = https.createServer(
      { key: read("key.pem"), cert: read("cert.pem") },
      (_request, response) => {
        requests++
        response.end("calendar")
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
    await wait(50)
    expect(sockets.every((socket) => socket.destroyed)).toBe(true)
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
    await expectAllClosed()
  })

  it("does the same with an IP address, and tells why the school failed", async () => {
    // The certificate has no such name.
    paths = ["blocked", "good", "blocked"]
    expect(await read({ timeout: 1_500 }, "127.0.0.1")).toBe(
      "ERR_TLS_CERT_ALTNAME_INVALID",
    )
    expect(sockets).toHaveLength(2)
  })

  it("stops at the time limit, after a few connections", async () => {
    paths = ["blocked"]
    expect(await read({ timeout: 3_600 })).toBe("ETIMEDOUT")
    expect(sockets).toHaveLength(MAX_CONNECTIONS)
    await expectAllClosed()
  })

  it("waits for the connection under way when another one breaks", async () => {
    paths = [
      (socket) => setTimeout(() => socket.destroy(), 900),
      (socket) => setTimeout(() => school.emit("connection", socket), 300),
    ]
    expect(await read()).toBe("calendar")
    expect(sockets).toHaveLength(2)
  })

  it("does not try again after an answer it refuses", async () => {
    paths = ["good"]
    const startedAt = Date.now()
    expect(await read({}, "127.0.0.1")).toBe("ERR_TLS_CERT_ALTNAME_INVALID")
    expect(Date.now() - startedAt).toBeLessThan(700)
    expect(sockets).toHaveLength(1)
  })

  it("closes everything when the caller stops", async () => {
    paths = ["blocked"]
    const caller = new AbortController()
    setTimeout(() => caller.abort(), 1_000)
    expect(await read({ signal: caller.signal })).toBe("ERR_CANCELED")
    expect(sockets).toHaveLength(2)
    await expectAllClosed()
    await wait(800)
    expect(sockets).toHaveLength(2)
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
        1_000,
      )
    }) as never)
    expect(await read()).toBe("calendar")
    expect(lookup).toHaveBeenCalledTimes(1)
    expect(sockets).toHaveLength(1)
    lookup.mockRestore()
  })
})
