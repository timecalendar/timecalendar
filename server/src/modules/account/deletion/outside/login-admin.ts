import { Inject, Injectable } from "@nestjs/common"
import {
  DELETION_SETTINGS,
  type DeletionSettings,
  type LoginAdminSettings,
} from "modules/account/deletion/deletion-settings"
import { OutsideError } from "modules/account/deletion/outside/outside-error"
import { z } from "zod"

const TIMEOUT_MS = 10_000
const PAGE = 500

const ID = z.string().min(1)
/** One without a date would be one we could judge wrongly: all are refused. */
const USERS = z.array(
  z.object({ id: ID, createdTimestamp: z.int().positive() }),
)
/** `null` is no address, like one that is missing. */
const USER = z.object({ id: ID, email: z.string().nullish() })
const USER_IN_FULL = USER.extend({ createdTimestamp: z.int().positive() })
const PROVIDERS = z.array(
  z.object({ identityProvider: ID, userId: z.string().optional() }),
)
const CONSENTS = z.array(
  z.object({
    additionalGrants: z.array(z.object({ client: ID.optional() })).default([]),
  }),
)
const SESSIONS = z.array(z.object({ id: ID }))
/** Its exact words, read from Keycloak 26.8.4: `{"error":"User not found"}`. */
const NOT_FOUND = z.object({ error: z.string().regex(/^user not found\.?$/i) })
const TOKEN = z.object({ access_token: ID, expires_in: z.number().default(0) })

/** A login, as the cleaning needs it, without its address. */
export interface ListedLogin {
  subject: string
  createdAt: Date
}

/** All that the login server knows of a person, for support. */
export interface LoginDetails {
  address: string | null
  createdAt: Date
  /** "google" or "apple", with the id they gave. None: the email address. */
  providers: { name: string; id: string | null }[]
}

/**
 * The login server has no such login any more, in its own words. An account can
 * be deleted for it.
 */
export class LoginGone extends OutsideError {}

/**
 * What the server may do at the login server: erase a login, end its sessions,
 * list the logins and read one. The service of nest-shared can neither
 * list logins nor end one session, and its errors hold the id of the person.
 */
@Injectable()
export class LoginAdmin {
  private readonly settings: LoginAdminSettings | null
  private token: { value: string; until: number } | null = null

  constructor(@Inject(DELETION_SETTINGS) settings: DeletionSettings) {
    this.settings = settings.loginAdmin
  }

  /** The issuer whose logins it manages. Null: it is not configured. */
  get issuer(): string | null {
    return this.settings?.issuer ?? null
  }

  /** Every login of the realm, without the ones of services. */
  async listLogins(): Promise<ListedLogin[]> {
    const users = await this.listUsers(USERS)
    return users.map(({ id, createdTimestamp }) => ({
      subject: id,
      createdAt: new Date(createdTimestamp),
    }))
  }

  /**
   * The logins with this address. The list is read whole and compared here: a
   * search would put the address in a path, which servers write in their logs.
   */
  async findByAddress(address: string): Promise<string[]> {
    const wanted = address.trim().toLowerCase()
    const users = await this.listUsers(z.array(USER))
    return users
      .filter(({ email }) => email?.toLowerCase() === wanted)
      .map(({ id }) => id)
  }

  /** For support. Print the providers and the date at most. */
  async readDetails(subject: string): Promise<LoginDetails> {
    const path = `/users/${encodeURIComponent(subject)}`
    const user = await this.read(path, USER_IN_FULL)
    if (user.id !== subject) throw unreadable()
    const providers = await this.read(`${path}/federated-identity`, PROVIDERS)
    return {
      address: user.email || null,
      createdAt: new Date(user.createdTimestamp),
      providers: providers.map(({ identityProvider, userId }) => ({
        name: identityProvider,
        id: userId ?? null,
      })),
    }
  }

  /** Null when the login has no address. Never store it, never log it. */
  async readAddress(subject: string): Promise<string | null> {
    const user = await this.read(`/users/${encodeURIComponent(subject)}`, USER)
    if (user.id !== subject) throw unreadable()
    return user.email || null
  }

  /** Its sessions end with it. A login already erased is a success. */
  async eraseLogin(subject: string): Promise<void> {
    try {
      await this.send("DELETE", `/users/${encodeURIComponent(subject)}`)
    } catch (error) {
      if (!(error instanceof LoginGone)) throw error
    }
  }

  /**
   * Ends every offline session of the login but one. The apps have no other
   * kind: they all ask for `offline_access`.
   */
  async endOtherSessions(subject: string, kept: string): Promise<void> {
    const login = `/users/${encodeURIComponent(subject)}`
    // The client of the server may not list the clients of the realm: the
    // consents name the ones that hold a session.
    const consents = await this.read(`${login}/consents`, CONSENTS)
    const clients = new Set(
      consents.flatMap(({ additionalGrants }) =>
        additionalGrants.flatMap(({ client }) => client ?? []),
      ),
    )
    const others: string[] = []
    for (const client of clients) {
      const sessions = await this.read(
        `${login}/offline-sessions/${encodeURIComponent(client)}`,
        SESSIONS,
      )
      others.push(...sessions.map(({ id }) => id).filter((id) => id !== kept))
    }

    // One that fails does not protect the ones after it.
    const ended = await Promise.allSettled(
      others.map((id) =>
        this.send(
          "DELETE",
          `/sessions/${encodeURIComponent(id)}?isOffline=true`,
        ).catch((error) => {
          if (!(error instanceof SessionGone)) throw error
        }),
      ),
    )
    const failed = ended.find(({ status }) => status === "rejected")
    if (failed?.status === "rejected") throw failed.reason
  }

  /** Each one once, also when the list moves between two pages. */
  private async listUsers<User extends { id: string }>(
    shape: z.ZodType<User[]>,
  ): Promise<User[]> {
    const users = new Map<string, User>()
    for (let first = 0; ; first += PAGE) {
      const page = await this.read(
        `/users?first=${first}&max=${PAGE}&briefRepresentation=true`,
        shape,
      )
      for (const user of page) users.set(user.id, user)
      if (page.length < PAGE) return [...users.values()]
    }
  }

  private async read<T>(path: string, shape: z.ZodType<T>): Promise<T> {
    return readAs(await this.send("GET", path), shape)
  }

  private async send(method: string, path: string): Promise<Response> {
    const { url, realm } = this.require()
    const ask = async () =>
      request(`${url}/admin/realms/${realm}${path}`, {
        method,
        headers: { authorization: `Bearer ${await this.getToken()}` },
      })
    let response = await ask()
    if (response.status === 401) {
      this.token = null
      response = await ask()
    }
    if (response.ok) return response
    // A 404 of a proxy, of a wrong address or of a missing realm proves nothing:
    // only the answer of Keycloak about a person does. It writes "Sesssion".
    const reason = response.status === 404 ? await response.text() : ""
    if (NOT_FOUND.safeParse(parseJson(reason)).success)
      throw new LoginGone("The login server does not know this login")
    if (/sess+ion not found/i.test(reason))
      throw new SessionGone("The login server does not know this session")
    throw new OutsideError(`The login server answered ${response.status}`)
  }

  private async getToken(): Promise<string> {
    if (this.token && this.token.until > Date.now()) return this.token.value
    const { url, realm, clientId, clientSecret } = this.require()
    const response = await request(
      `${url}/realms/${realm}/protocol/openid-connect/token`,
      {
        method: "POST",
        body: new URLSearchParams({
          grant_type: "client_credentials",
          client_id: clientId,
          client_secret: clientSecret,
        }),
      },
    )
    if (!response.ok)
      throw new OutsideError(
        `The login server refused the server itself: ${response.status}`,
      )
    const { access_token, expires_in } = await readAs(response, TOKEN)
    this.token = {
      value: access_token,
      until: Date.now() + expires_in * 1000 - 15_000,
    }
    return access_token
  }

  private require(): LoginAdminSettings {
    if (!this.settings)
      throw new OutsideError("The login server is not configured")
    return this.settings
  }
}

class SessionGone extends OutsideError {}

const request = async (url: string, init: RequestInit) => {
  try {
    return await fetch(url, {
      ...init,
      redirect: "error",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    })
  } catch {
    // The cause names the address, which can hold the id of a person.
    throw new OutsideError("The login server does not answer")
  }
}

const unreadable = () =>
  new OutsideError("The login server gave an answer we cannot read")

const parseJson = (text: string): unknown => {
  try {
    return JSON.parse(text)
  } catch {
    return null
  }
}

const readAs = async <T>(
  response: Response,
  shape: z.ZodType<T>,
): Promise<T> => {
  const answer = shape.safeParse(await response.json().catch(() => null))
  if (!answer.success) throw unreadable()
  return answer.data
}
