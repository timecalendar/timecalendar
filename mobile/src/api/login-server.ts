/** A session as the login server knows it. */
export interface LoginSession {
  issuer: string
  clientId: string
  refreshToken: string
}

const TIMEOUT_MS = 15_000

/**
 * Ends one session on the login server (RFC 7009): the other devices of the student
 * stay. It answers 200 for a session already ended too. Null without an answer.
 */
export async function revokeSession(
  session: LoginSession,
): Promise<number | null> {
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), TIMEOUT_MS)
  const form = {
    client_id: session.clientId,
    token: session.refreshToken,
    token_type_hint: "refresh_token",
  }
  try {
    const response = await fetch(
      `${session.issuer}/protocol/openid-connect/revoke`,
      {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: Object.entries(form)
          .map(([name, value]) => `${name}=${encodeURIComponent(value)}`)
          .join("&"),
        signal: controller.signal,
      },
    )
    return response.status
  } catch {
    return null
  } finally {
    clearTimeout(timeout)
  }
}
