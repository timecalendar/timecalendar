import { execFileSync } from "node:child_process"
import { mkdtempSync, readFileSync, rmSync } from "node:fs"
import { request as httpRequest } from "node:http"
import { createServer as createHttpsServer } from "node:https"
import type { AddressInfo, Server } from "node:net"
import { tmpdir } from "node:os"
import { join } from "node:path"

// WebKit refuses the cookies of a session over http: https, for the tests that
// have one.

export const listen = async (server: Server) => {
  await new Promise<void>((resolve) =>
    server.listen(0, "127.0.0.1", () => resolve()),
  )
  return (server.address() as AddressInfo).port
}

const newCertificate = () => {
  const directory = mkdtempSync(join(tmpdir(), "web-session-e2e-"))
  const [key, cert] = [join(directory, "key.pem"), join(directory, "cert.pem")]
  execFileSync(
    "openssl",
    [
      "req",
      "-x509",
      "-newkey",
      "rsa:2048",
      "-nodes",
      "-days",
      "2",
      "-subj",
      "/CN=localhost",
      "-addext",
      "subjectAltName=DNS:localhost",
      "-keyout",
      key,
      "-out",
      cert,
    ],
    { stdio: "ignore" },
  )
  const certificate = { key: readFileSync(key), cert: readFileSync(cert) }
  rmSync(directory, { recursive: true })
  return certificate
}

/** Files of a test, by address, next to those of the website. */
export type OwnFiles = Record<string, { type: string; body: string }>

/** Ends https, as the proxy in front of the real website does. */
export const startHttps = async (appPort: number, own: OwnFiles = {}) => {
  const server = createHttpsServer(newCertificate(), (request, response) => {
    const { method, url, headers } = request
    const file = own[url ?? ""]
    if (file)
      return void response.setHeader("content-type", file.type).end(file.body)
    const toApp = httpRequest(
      { host: "127.0.0.1", port: appPort, method, path: url, headers },
      (answer) => {
        response.writeHead(answer.statusCode ?? 502, answer.headers)
        answer.pipe(response)
      },
    )
    toApp.on("error", () => response.destroy())
    request.pipe(toApp)
  })
  return { server, port: await listen(server) }
}
