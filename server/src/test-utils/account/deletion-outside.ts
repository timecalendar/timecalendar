import { generateKeyPairSync, randomUUID } from "node:crypto"
import {
  createServer,
  type IncomingMessage,
  type Server,
  type ServerResponse,
} from "node:http"
import {
  type AddressInfo,
  createServer as createTcpServer,
  type Server as TcpServer,
} from "node:net"
import { text } from "node:stream/consumers"
import {
  DELETION_SETTINGS,
  type DeletionSettings,
} from "modules/account/deletion/deletion-settings"

export type OutsidePart = "login" | "apple" | "storage" | "mail"

interface Login {
  id: string
  email?: string | null
  createdAt: Date
  /** The offline sessions, by client. */
  sessions: { id: string; client: string }[]
  /** Google or Apple, with the id they gave. */
  providers: { identityProvider: string; userId: string }[]
}

const BUCKET = "records"
const LOGIN_NOT_FOUND = { error: "User not found" }

/**
 * Everything a deletion talks to, for tests: the login server, Apple, the
 * storage of the records and the mail server, on ports of this computer. A part
 * in `down` answers an error, and one in `silent` never answers.
 */
export class DeletionOutside {
  readonly logins = new Map<string, Login>()
  /** By the name of the object. */
  readonly records = new Map<string, string>()
  /** The Apple token kept for a login, by the access token that reads it. */
  readonly appleTokens = new Map<string, string>()
  readonly withdrawn: string[] = []
  readonly mails: { to: string; text: string }[] = []
  readonly refusedAddresses = new Set<string>()
  /**
   * What the mail server says instead of "ok" to a command that starts so.
   * "." is the end of the message.
   */
  readonly mailReplies = new Map<string, string>()
  /** As real mail servers: the whole envelope is sent without waiting. */
  hasPipelining = false
  /** The commands the mail server received. */
  readonly mailCommands: string[] = []
  readonly down = new Set<OutsidePart>()
  readonly silent = new Set<OutsidePart>()
  /** "METHOD path", as they came. */
  readonly requests: string[] = []
  /** The answer 404 about a login that is not there. Default: as Keycloak. */
  loginNotFound: unknown = LOGIN_NOT_FOUND
  /** Runs before a login is erased or read, to change something just then. */
  onLoginRequest: (() => Promise<void>) | null = null

  settings!: DeletionSettings
  private http!: Server
  private smtp!: TcpServer

  get issuer(): string {
    return `${this.settings.loginAdmin!.url}/realms/students`
  }

  /** Gives these settings to a test application. */
  get override() {
    return { provide: DELETION_SETTINGS, useValue: this.settings }
  }

  async start(): Promise<void> {
    this.http = createServer((request, response) => {
      this.answer(request, response).catch(() => response.destroy())
    })
    this.smtp = createTcpServer((socket) => {
      socket.on("error", () => undefined)
      if (this.down.has("mail")) return socket.destroy()
      const mail = { to: "", text: "" }
      let hasRecipient = false
      let received = ""
      const replyTo = (command: string) =>
        [...this.mailReplies].find(([start]) => command.startsWith(start))?.[1]
      let isText = false
      socket.write("220 test\r\n")
      socket.on("data", (chunk) => {
        received += chunk.toString()
        for (;;) {
          const end = received.indexOf(isText ? "\r\n.\r\n" : "\r\n")
          if (end < 0) return
          const line = received.slice(0, end)
          received = received.slice(end + (isText ? 5 : 2))
          if (!isText) this.mailCommands.push(line)
          const reply = replyTo(isText ? "." : line)
          if (reply) {
            isText = false
            socket.write(`${reply}\r\n`)
          } else if (isText) {
            isText = false
            this.mails.push({ ...mail, text: decodeMail(line) })
            socket.write("250 accepted\r\n")
          } else if (line.startsWith("RCPT TO:")) {
            mail.to = line.match(/<(.*)>/)?.[1] ?? ""
            hasRecipient = !this.refusedAddresses.has(mail.to)
            socket.write(
              hasRecipient
                ? "250 ok\r\n"
                : `550 5.1.1 no such person ${mail.to}\r\n`,
            )
          } else if (line === "DATA" && !hasRecipient) {
            socket.write("554 no recipient\r\n")
          } else if (line.startsWith("EHLO") && this.hasPipelining) {
            socket.write("250-test\r\n250 PIPELINING\r\n")
          } else if (line === "DATA") {
            isText = true
            socket.write("354 go on\r\n")
          } else if (line === "QUIT") socket.end("221 bye\r\n")
          else socket.write("250 ok\r\n")
        }
      })
    })
    const [url, mailPort] = await Promise.all([
      listen(this.http),
      listen(this.smtp),
    ])
    const address = `http://127.0.0.1:${url}`
    this.settings = {
      loginAdmin: {
        issuer: `${address}/realms/students`,
        url: address,
        realm: "students",
        clientId: "account-deletion",
        clientSecret: "secret",
      },
      apple: {
        revokeUrl: `${address}/apple/revoke`,
        clientId: "app.example.signin",
        teamId: "TEAM",
        keyId: "KEY",
        key: generateKeyPairSync("ec", { namedCurve: "P-256" }).privateKey,
      },
      records: {
        endpoint: address,
        region: "auto",
        bucket: BUCKET,
        prefix: "test/",
        accessKeyId: "id",
        secretAccessKey: "secret",
        hashKey: "hash key",
      },
      mail: {
        url: `smtp://127.0.0.1:${mailPort}/?ignoreTLS=true`,
        from: "TimeCalendar <account@example.test>",
      },
      keptLogins: [],
      hasDeletionJob: true,
    }
  }

  async stop(): Promise<void> {
    this.http.closeAllConnections()
    await Promise.all([
      new Promise((done) => this.http.close(done)),
      new Promise((done) => this.smtp.close(done)),
    ])
  }

  /** Between two tests. The settings stay: the application holds them. */
  reset(): void {
    for (const kept of [
      this.logins,
      this.records,
      this.appleTokens,
      this.refusedAddresses,
      this.mailReplies,
      this.down,
      this.silent,
    ])
      kept.clear()
    this.withdrawn.length = 0
    this.mails.length = 0
    this.mailCommands.length = 0
    this.hasPipelining = false
    this.requests.length = 0
    this.onLoginRequest = null
    this.loginNotFound = LOGIN_NOT_FOUND
  }

  addLogin(login: Partial<Login> = {}): Login {
    const id = login.id ?? randomUUID()
    const added = {
      id,
      email: `${id}@example.test`,
      createdAt: new Date(),
      sessions: [],
      providers: [],
      ...login,
    }
    this.logins.set(id, added)
    return added
  }

  private async answer(request: IncomingMessage, response: ServerResponse) {
    const url = new URL(request.url!, "http://outside")
    const path = decodeURIComponent(url.pathname)
    const body = await text(request)
    this.requests.push(`${request.method} ${path}`)
    const part = path.startsWith("/apple")
      ? "apple"
      : path.startsWith(`/${BUCKET}`)
        ? "storage"
        : "login"
    if (this.silent.has(part)) return
    const send = (status: number, content?: unknown) => {
      response.writeHead(status, {
        "content-type":
          typeof content === "string" ? "application/xml" : "application/json",
      })
      response.end(
        typeof content === "string" ? content : JSON.stringify(content),
      )
    }
    if (this.down.has(part)) return send(500, { error: "down" })
    if (part === "storage") return this.answerStorage(request, url, body, send)
    const form = new URLSearchParams(body)
    if (part === "apple") {
      this.withdrawn.push(form.get("token") ?? "")
      return send(200, {})
    }
    if (path.endsWith("/token") && path.includes("/broker/")) {
      const token = this.appleTokens.get(form.get("token") ?? "")
      return token
        ? send(200, { access_token: token })
        : send(400, { error: "invalid_token" })
    }
    if (path.endsWith("/token"))
      return send(200, { access_token: "admin", expires_in: 60 })
    return this.answerAdmin(request.method!, path, url, send)
  }

  private async answerAdmin(
    method: string,
    path: string,
    url: URL,
    send: (status: number, content?: unknown) => void,
  ) {
    const [, , , , kind, id, list, client] = path.split("/")
    if (kind === "sessions") {
      for (const login of this.logins.values()) {
        const index = login.sessions.findIndex((session) => session.id === id)
        if (index < 0) continue
        login.sessions.splice(index, 1)
        return send(204)
      }
      return send(404, { error: "Sesssion not found" })
    }
    if (!id) {
      const first = Number(url.searchParams.get("first"))
      const max = Number(url.searchParams.get("max"))
      const users = [...this.logins.values()].map(toUser)
      return send(200, users.slice(first, first + max))
    }
    await this.onLoginRequest?.()
    const login = this.logins.get(id)
    if (!login) return send(404, this.loginNotFound)
    if (method === "DELETE") {
      this.logins.delete(id)
      return send(204)
    }
    if (list === "federated-identity") return send(200, login.providers)
    if (list === "consents")
      return send(
        200,
        [...new Set(login.sessions.map((session) => session.client))].map(
          (name) => ({ additionalGrants: [{ client: name }] }),
        ),
      )
    if (list === "offline-sessions")
      return send(
        200,
        login.sessions.filter((session) => session.client === client),
      )
    return send(200, toUser(login))
  }

  private answerStorage(
    { method }: IncomingMessage,
    url: URL,
    body: string,
    send: (status: number, content?: unknown) => void,
  ) {
    const name = url.pathname.split("/").slice(2).join("/")
    if (method === "PUT") {
      this.records.set(name, body)
      return send(200)
    }
    if (name) return send(200, this.records.get(name) ?? "")
    const prefix = url.searchParams.get("prefix") ?? ""
    const names = [...this.records.keys()].filter((key) =>
      key.startsWith(prefix),
    )
    return send(
      200,
      `<?xml version="1.0"?><ListBucketResult><IsTruncated>false</IsTruncated>${names
        .map((key) => `<Contents><Key>${key}</Key></Contents>`)
        .join("")}</ListBucketResult>`,
    )
  }
}

const toUser = ({ id, email, createdAt }: Login) => ({
  id,
  username: email,
  email,
  createdTimestamp: +createdAt,
})

const listen = (server: Server | TcpServer) =>
  new Promise<number>((resolve) => {
    server.listen(0, "127.0.0.1", () =>
      resolve((server.address() as AddressInfo).port),
    )
  })

/** The text of a mail, written in "quoted-printable". */
const decodeMail = (mail: string) =>
  Buffer.from(
    mail
      .replace(/=\r\n/g, "")
      .replace(/=([0-9A-F]{2})/g, (_, code: string) =>
        String.fromCharCode(parseInt(code, 16)),
      ),
    "latin1",
  ).toString("utf8")
