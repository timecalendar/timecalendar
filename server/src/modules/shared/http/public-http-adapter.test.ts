import { execFileSync } from "node:child_process"
import { mkdtempSync, readFileSync, rmSync } from "node:fs"
import http from "node:http"
import https from "node:https"
import { AddressInfo } from "node:net"
import { tmpdir } from "node:os"
import { join } from "node:path"
import tls from "node:tls"
import axios from "axios"
import { LinkRefusedError } from "modules/shared/http/link-refusal"
import {
  destroyPublicHttpPool,
  getPublicHttpPoolStats,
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
})
