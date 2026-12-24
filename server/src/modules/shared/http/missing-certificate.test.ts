import { execFileSync } from "node:child_process"
import { mkdtempSync, readFileSync, rmSync } from "node:fs"
import https from "node:https"
import { AddressInfo } from "node:net"
import { tmpdir } from "node:os"
import { join } from "node:path"
import axios from "axios"

const mockCertificates: string[] = []
jest.mock("modules/shared/http/intermediate-certificates", () => ({
  INTERMEDIATE_CERTIFICATES: mockCertificates,
}))

/** A root, an intermediate it signs, and a school that forgets to send it. */
const createChain = (directory: string) => {
  const openssl = (...args: string[]) =>
    execFileSync("openssl", args, { cwd: directory, stdio: "pipe" })
  const curve = "ec_paramgen_curve:prime256v1"
  const issue = (name: string, extension: string, issuer?: string) => {
    const files = `-keyout ${name}.key -out ${name}.pem -subj /CN=${name}`
    const signer = issuer ? ` -CA ${issuer}.pem -CAkey ${issuer}.key` : ""
    const command = `req -x509 -newkey ec -pkeyopt ${curve} -nodes -days 2 ${files} -addext ${extension}${signer}`
    openssl(...command.split(" "))
  }
  issue("root", "keyUsage=critical,keyCertSign")
  issue("intermediate", "keyUsage=critical,keyCertSign", "root")
  issue("school", "subjectAltName=DNS:localhost", "intermediate")
  return (file: string) => readFileSync(join(directory, file), "utf-8")
}

describe("a school that does not send its intermediate certificate", () => {
  const directory = mkdtempSync(join(tmpdir(), "certificates-"))
  let read: (file: string) => string
  let server: https.Server
  let port: number

  beforeAll(async () => {
    read = createChain(directory)
    server = https.createServer(
      { key: read("school.key"), cert: read("school.pem") },
      (_request, response) => response.end("calendar"),
    )
    await new Promise<void>((resolve) =>
      server.listen(0, "127.0.0.1", () => resolve()),
    )
    port = (server.address() as AddressInfo).port
  })

  afterAll(async () => {
    rmSync(directory, { recursive: true, force: true })
    await new Promise((resolve) => server.close(resolve))
  })

  // The adapter reads the certificates once: each case loads its own.
  const fetchSchool = async (host: string, certificates: string[]) => {
    mockCertificates.splice(0, Infinity, ...certificates)
    let request: Promise<unknown> | undefined
    jest.isolateModules(() => {
      const { publicHttpAdapter } =
        // oxlint-disable-next-line typescript/no-require-imports
        require("modules/shared/http/public-http-adapter") as typeof import("modules/shared/http/public-http-adapter")
      request = axios.get(`https://${host}:${port}/`, {
        adapter: publicHttpAdapter,
      })
    })
    return request!.then(
      (response) => (response as { data: string }).data,
      (error: { code?: string }) => error.code,
    )
  }

  it("is refused without the certificates we ship", async () => {
    expect(await fetchSchool("localhost", [])).toBe(
      "UNABLE_TO_VERIFY_LEAF_SIGNATURE",
    )
  })

  it("is refused when only the intermediate is known: it brings no trust", async () => {
    expect(await fetchSchool("localhost", [read("intermediate.pem")])).toBe(
      "UNABLE_TO_GET_ISSUER_CERT",
    )
  })

  it("is opened when the intermediate leads to a trusted root", async () => {
    const chain = [read("root.pem"), read("intermediate.pem")]
    expect(await fetchSchool("localhost", chain)).toBe("calendar")
  })

  it("is refused under another name", async () => {
    const chain = [read("root.pem"), read("intermediate.pem")]
    expect(await fetchSchool("127.0.0.1", chain)).toBe(
      "ERR_TLS_CERT_ALTNAME_INVALID",
    )
  })
})
