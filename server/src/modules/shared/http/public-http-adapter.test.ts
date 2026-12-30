import { execFileSync } from "node:child_process"
import { mkdtempSync, readFileSync, rmSync } from "node:fs"
import http from "node:http"
import https from "node:https"
import { AddressInfo, Socket } from "node:net"
import { tmpdir } from "node:os"
import { join } from "node:path"
import tls from "node:tls"
import axios from "axios"
import { LinkRefusedError } from "modules/shared/http/link-refusal"
import {
  destroyPublicHttpPool,
  getPublicHttpPoolStats,
  MAX_POOLED_ORIGINS,
  publicHttpAdapter,
} from "modules/shared/http/public-http-adapter"

describe("publicHttpAdapter keep-alive pool", () => {
  const dir = mkdtempSync(join(tmpdir(), "public-http-adapter-"))
  let tlsServer: https.Server
  let tlsPort: number
  let tlsConnections = 0
  let tlsHandler: http.RequestListener

  beforeAll(async () => {
    execFileSync(
      "openssl",
      [
        "req",
        "-x509",
        "-newkey",
        "ec",
        "-pkeyopt",
        "ec_paramgen_curve:prime256v1",
        "-nodes",
        "-days",
        "2",
        "-keyout",
        "key.pem",
        "-out",
        "cert.pem",
        "-subj",
        "/CN=localhost",
        "-addext",
        "subjectAltName=DNS:localhost,IP:127.0.0.1",
      ],
      { cwd: dir, stdio: "pipe" },
    )
    const key = readFileSync(join(dir, "key.pem"), "utf-8")
    const cert = readFileSync(join(dir, "cert.pem"), "utf-8")
    jest.spyOn(tls, "getCACertificates").mockReturnValue([cert])

    tlsServer = https.createServer({ key, cert }, (req, res) =>
      tlsHandler(req, res),
    )
    tlsServer.on("secureConnection", () => {
      tlsConnections += 1
    })
    await new Promise<void>((resolve) =>
      tlsServer.listen(0, "127.0.0.1", resolve),
    )
    tlsPort = (tlsServer.address() as AddressInfo).port
  })

  beforeEach(() => {
    tlsConnections = 0
    tlsHandler = (_req, res) => res.end("ok")
    destroyPublicHttpPool()
  })

  afterAll(async () => {
    destroyPublicHttpPool()
    jest.restoreAllMocks()
    tlsServer.closeAllConnections()
    await new Promise((resolve) => tlsServer.close(resolve))
    rmSync(dir, { recursive: true, force: true })
  })

  it("reuses a single TLS connection across sequential requests to the same origin", async () => {
    const url = `https://localhost:${tlsPort}/cal.ics`
    for (let i = 0; i < 20; i++) {
      const res = await axios.get<string>(url, { adapter: publicHttpAdapter })
      expect(res.data).toBe("ok")
    }

    expect(tlsConnections).toBe(1)
    expect(getPublicHttpPoolStats().pooledOrigins).toBe(1)
  })

  it("never admits refused private hosts into the pool (0 leaked socket keys)", async () => {
    for (let i = 1; i <= 50; i++) {
      const scheme = i % 2 === 0 ? "https" : "http"
      await expect(
        axios.get(`${scheme}://10.0.0.${i}/cal.ics`, {
          adapter: publicHttpAdapter,
        }),
      ).rejects.toBeInstanceOf(LinkRefusedError)
    }

    expect(getPublicHttpPoolStats()).toEqual({
      pooledOrigins: 0,
      activeSocketKeys: 0,
      freeSocketKeys: 0,
    })
  })

  it("uses a fresh agent on cross-origin redirects and refuses private redirect targets", async () => {
    const url = `https://localhost:${tlsPort}/redirect`
    // First warm the pool for this origin
    await axios.get(`https://localhost:${tlsPort}/ok`, {
      adapter: publicHttpAdapter,
    })
    expect(getPublicHttpPoolStats().pooledOrigins).toBe(1)

    tlsHandler = (_req, res) => {
      res.writeHead(302, {
        location: "http://169.254.169.254/latest/meta-data",
      })
      res.end()
    }

    await expect(
      axios.get(url, { adapter: publicHttpAdapter }),
    ).rejects.toBeInstanceOf(LinkRefusedError)
  })

  it("propagates per-request AbortSignal on pooled origins via AsyncLocalStorage", async () => {
    const url = `https://localhost:${tlsPort}/`
    await axios.get(url, { adapter: publicHttpAdapter })
    expect(getPublicHttpPoolStats().pooledOrigins).toBe(1)

    tlsHandler = () => {
      // Never respond so caller abort cancels the in-flight request
    }
    const controller = new AbortController()
    setTimeout(() => controller.abort(), 50)

    await expect(
      axios.get(url, {
        adapter: publicHttpAdapter,
        signal: controller.signal,
      }),
    ).rejects.toMatchObject({ code: "ERR_CANCELED" })
  })

  it("destroys all idle pooled sockets cleanly on destroyPublicHttpPool()", async () => {
    const url = `https://localhost:${tlsPort}/cal.ics`
    await axios.get(url, { adapter: publicHttpAdapter })
    expect(getPublicHttpPoolStats().pooledOrigins).toBe(1)

    destroyPublicHttpPool()
    expect(getPublicHttpPoolStats()).toEqual({
      pooledOrigins: 0,
      activeSocketKeys: 0,
      freeSocketKeys: 0,
    })
  })

  it("invokes caller beforeRedirect hook on redirects", async () => {
    const seenRedirects: string[] = []
    tlsHandler = (req, res) => {
      if (req.url === "/start") {
        res.writeHead(302, { location: `https://localhost:${tlsPort}/final` })
        res.end()
        return
      }
      res.end("redirected-ok")
    }

    const res = await axios.get<string>(`https://localhost:${tlsPort}/start`, {
      adapter: publicHttpAdapter,
      beforeRedirect: (options: Record<string, unknown>) => {
        if (typeof options.href === "string") seenRedirects.push(options.href)
      },
    })

    expect(res.data).toBe("redirected-ok")
    expect(seenRedirects).toEqual([`https://localhost:${tlsPort}/final`])
  })

  it("does not destroy an active download when admitting 128 other origins", async () => {
    let releaseDownload: (() => void) | undefined
    let downloadStartedResolve: (() => void) | undefined
    const downloadStarted = new Promise<void>((resolve) => {
      downloadStartedResolve = resolve
    })

    const server = http.createServer((req, res) => {
      if (req.url === "/slow") {
        res.writeHead(200, { "content-type": "text/plain" })
        res.write("part1-")
        downloadStartedResolve?.()
        releaseDownload = () => res.end("part2")
        return
      }
      res.end("ok")
    })
    await new Promise<void>((resolve) => server.listen(0, "0.0.0.0", resolve))
    const { port } = server.address() as AddressInfo

    try {
      // Warm origin 1 so it sits at the LRU head of originPool.
      const warm = await axios.get<string>(`http://127.0.0.1:${port}/ok`, {
        adapter: publicHttpAdapter,
      })
      expect(warm.data).toBe("ok")

      // Hold an active download open on origin 1.
      const activeDownload = axios.get<string>(
        `http://127.0.0.1:${port}/slow`,
        { adapter: publicHttpAdapter },
      )
      await downloadStarted

      // Admit MAX_POOLED_ORIGINS (128) other distinct origins while origin 1 is active.
      for (let i = 2; i <= MAX_POOLED_ORIGINS + 1; i++) {
        const res = await axios.get<string>(`http://127.0.0.${i}:${port}/ok`, {
          adapter: publicHttpAdapter,
        })
        expect(res.data).toBe("ok")
      }

      expect(getPublicHttpPoolStats().pooledOrigins).toBeLessThanOrEqual(
        MAX_POOLED_ORIGINS,
      )

      // Finish the active download on origin 1: it must still complete intact.
      releaseDownload?.()
      const slowRes = await activeDownload
      expect(slowRes.data).toBe("part1-part2")
    } finally {
      destroyPublicHttpPool()
      server.closeAllConnections()
      await new Promise((resolve) => server.close(resolve))
    }
  })

  it("does not inherit an earlier aborted signal for a queued 17th request when socket 1 closes", async () => {
    const heldResponses = new Map<string, http.ServerResponse>()
    let reached16Resolve: (() => void) | undefined
    const reached16 = new Promise<void>((resolve) => {
      reached16Resolve = resolve
    })

    const server = http.createServer((req, res) => {
      if (req.url === "/warm") {
        res.end("warm")
        return
      }
      if (req.url?.startsWith("/hold-")) {
        heldResponses.set(req.url, res)
        if (heldResponses.size === 16) reached16Resolve?.()
        return
      }
      res.end(`done:${req.url}`)
    })
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve))
    const { port } = server.address() as AddressInfo

    try {
      // Warm origin so the pooled agent (maxSockets: 16) is admitted; request 0's
      // internal AbortController is now aborted.
      await axios.get<string>(`http://127.0.0.1:${port}/warm`, {
        adapter: publicHttpAdapter,
      })

      // Occupy all 16 sockets on the pooled agent.
      const heldRequests = Array.from({ length: 16 }, (_, idx) =>
        axios.get<string>(`http://127.0.0.1:${port}/hold-${idx + 1}`, {
          adapter: publicHttpAdapter,
        }),
      )
      await reached16

      // Enqueue a 17th request behind the 16 busy sockets.
      const queued17 = axios.get<string>(`http://127.0.0.1:${port}/queued-17`, {
        adapter: publicHttpAdapter,
      })
      await new Promise((resolve) => setTimeout(resolve, 20))

      // Close socket 1 with Connection: close so Node creates a replacement socket
      // for queued request 17 from socket 1's close handler after request 1's
      // AbortController has already aborted.
      const firstRes = heldResponses.get("/hold-1")!
      firstRes.writeHead(200, { connection: "close" })
      firstRes.end("first-closed")

      // Queued 17th request must connect with its own live signal and succeed.
      const res17 = await queued17
      expect(res17.data).toBe("done:/queued-17")

      // Release remaining 15 requests.
      for (const [path, res] of heldResponses) {
        if (path === "/hold-1") continue
        res.end(`released:${path}`)
      }
      const results = await Promise.all(heldRequests)
      expect(results[0].data).toBe("first-closed")
      expect(results).toHaveLength(16)
    } finally {
      destroyPublicHttpPool()
      server.closeAllConnections()
      await new Promise((resolve) => server.close(resolve))
    }
  })

  it("retries once on a fresh connection when an idle keep-alive socket resets before headers on GET, but not on POST", async () => {
    const serverSockets: Socket[] = []
    let resetSocketOnce: Socket | undefined
    let requestCount = 0

    const server = http.createServer((req, res) => {
      if (resetSocketOnce && req.socket === resetSocketOnce) {
        resetSocketOnce = undefined
        req.socket.resetAndDestroy()
        return
      }
      requestCount += 1
      res.end(`ok-${requestCount}`)
    })
    server.on("connection", (socket) => {
      serverSockets.push(socket)
    })
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve))
    const { port } = server.address() as AddressInfo

    try {
      const url = `http://127.0.0.1:${port}/cal.ics`
      // Request 1 populates the keep-alive pool with socket 0.
      const first = await axios.get<string>(url, { adapter: publicHttpAdapter })
      expect(first.data).toBe("ok-1")
      expect(serverSockets).toHaveLength(1)

      // Simulate server resetting the idle keep-alive socket when GET 2 reuses it.
      resetSocketOnce = serverSockets[0]

      const second = await axios.get<string>(url, {
        adapter: publicHttpAdapter,
        timeout: 5_000,
      })
      expect(second.data).toBe("ok-2")
      expect(serverSockets.length).toBeGreaterThanOrEqual(2)

      // Warm a fresh keep-alive socket in the pool, then reset it on a non-idempotent POST.
      const third = await axios.get<string>(url, { adapter: publicHttpAdapter })
      expect(third.data).toBe("ok-3")

      resetSocketOnce = serverSockets[serverSockets.length - 1]

      await expect(
        axios.post<string>(url, "body", {
          adapter: publicHttpAdapter,
          timeout: 5_000,
        }),
      ).rejects.toMatchObject({ code: "ECONNRESET" })
    } finally {
      destroyPublicHttpPool()
      server.closeAllConnections()
      await new Promise((resolve) => server.close(resolve))
    }
  })
})
