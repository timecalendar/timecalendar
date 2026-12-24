// The login server (Keycloak). Its addresses and answers carry codes and tokens:
// nothing here is ever logged.

/** A session as the login server knows it. */
export interface LoginSession {
  issuer: string
  clientId: string
  refreshToken: string
}

export type Tokens = {
  readonly accessToken: string
  readonly refreshToken: string
  readonly idToken: string | null
  /** Seconds. */
  readonly expiresIn: number
}

export type TokenAnswer =
  | { readonly status: "tokens"; readonly tokens: Tokens }
  /** The login server said no, with the name of its error. */
  | { readonly status: "refused"; readonly error: string }
  /** It answered something else: a server in trouble, or the page of a Wi-Fi. */
  | { readonly status: "trouble" }
  | { readonly status: "noAnswer" }

const TIMEOUT_MS = 15_000

/** Null without an answer, or when it is cut before `read` ends. */
async function send<T>(
  url: string,
  form: Record<string, string> | null,
  read: (response: Response) => T | Promise<T>,
): Promise<T | null> {
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), TIMEOUT_MS)
  try {
    const response = await fetch(url, {
      signal: controller.signal,
      ...(form && {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: toQuery(form),
      }),
    })
    return await read(response)
  } catch {
    return null
  } finally {
    clearTimeout(timeout)
  }
}

export const toQuery = (values: Record<string, string>): string =>
  Object.entries(values)
    .map(([name, value]) => `${name}=${encodeURIComponent(value)}`)
    .join("&")

function parseObject(text: string): Record<string, unknown> {
  try {
    return (JSON.parse(text) ?? {}) as Record<string, unknown>
  } catch {
    return {}
  }
}

function readTokenAnswer(status: number, text: string): TokenAnswer {
  const body = parseObject(text)
  const { access_token, refresh_token, id_token, expires_in, error } = body
  if (status === 200) {
    return typeof access_token === "string" && typeof refresh_token === "string"
      ? {
          status: "tokens",
          tokens: {
            accessToken: access_token,
            refreshToken: refresh_token,
            idToken: typeof id_token === "string" ? id_token : null,
            expiresIn: typeof expires_in === "number" ? expires_in : 0,
          },
        }
      : { status: "trouble" }
  }
  return (status === 400 || status === 401) && typeof error === "string"
    ? { status: "refused", error }
    : { status: "trouble" }
}

/** Asks for tokens: with the code of a sign-in, or with a refresh token. */
export async function requestTokens(
  issuer: string,
  form: Record<string, string>,
): Promise<TokenAnswer> {
  const answer = await send(
    `${issuer}/protocol/openid-connect/token`,
    form,
    async (response) => readTokenAnswer(response.status, await response.text()),
  )
  return answer ?? { status: "noAnswer" }
}

/** Before a sign-in page is opened: a browser would show its own error page. */
export async function checkLoginServer(
  issuer: string,
): Promise<"up" | "trouble" | "noAnswer"> {
  const status = await send(
    `${issuer}/.well-known/openid-configuration`,
    null,
    (response) => response.status,
  )
  if (status === null) return "noAnswer"
  return status === 200 ? "up" : "trouble"
}

/**
 * Ends one session on the login server (RFC 7009): the other devices of the student
 * stay. It answers 200 for a session already ended too. Null without an answer.
 */
export function revokeSession(session: LoginSession): Promise<number | null> {
  return send(
    `${session.issuer}/protocol/openid-connect/revoke`,
    {
      client_id: session.clientId,
      token: session.refreshToken,
      token_type_hint: "refresh_token",
    },
    (response) => response.status,
  )
}
