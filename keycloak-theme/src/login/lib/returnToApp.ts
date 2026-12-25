import { recall, remember } from "./tabMemory"

/**
 * An error page of Keycloak has no button back to the app that opened it. The
 * place where the app waits is in the URL of the error page, or in the ones of
 * the first pages of the same sign-in, so those are kept.
 */
type ReturnAddress = { redirectUri: string; state: string }

// The phone app, and its test versions such as "….dev".
const PHONE_APP = "fr.samuelprak.timecalendar"

// The address comes from the URL, which anybody can write: only our own apps
// are accepted, never another website.
const isOurApp = (address: string) => {
  const [scheme = ""] = address.split("://")
  if (scheme === PHONE_APP || scheme.startsWith(`${PHONE_APP}.`)) return true
  try {
    const { protocol, hostname } = new URL(address)
    if (protocol === "https:")
      return (
        hostname === "timecalendar.app" ||
        hostname.endsWith(".timecalendar.app")
      )
    return (
      protocol === "http:" &&
      (hostname === "localhost" || hostname.endsWith(".localhost"))
    )
  } catch {
    return false
  }
}

const fromClientData = (encoded: string): Partial<ReturnAddress> => {
  try {
    const json = atob(encoded.replaceAll("-", "+").replaceAll("_", "/"))
    const data = JSON.parse(json) as { ru?: string; st?: string }
    return { redirectUri: data.ru, state: data.st }
  } catch {
    return {}
  }
}

/** Where Google or Apple answers. Keycloak puts the client data last in `state`. */
const isProviderAnswer = (pathname: string) =>
  /\/broker\/[^/]+\/endpoint$/.test(pathname)

const readReturnAddress = (pageUrl: string): ReturnAddress | undefined => {
  const { pathname, searchParams: query } = new URL(pageUrl)
  const clientData = isProviderAnswer(pathname)
    ? query.get("state")?.split(".")[3]
    : query.get("client_data")
  const { redirectUri, state } = clientData
    ? fromClientData(clientData)
    : {
        redirectUri: query.get("redirect_uri") ?? undefined,
        state: query.get("state") ?? undefined,
      }
  return redirectUri && state && isOurApp(redirectUri)
    ? { redirectUri, state }
    : undefined
}

/** Often open in another browser than the app, sometimes on a computer. */
const isEmailLink = (pageUrl: string) =>
  new URL(pageUrl).pathname.endsWith("/login-actions/action-token")

export const rememberReturnAddress = (pageUrl: string) => {
  const address = readReturnAddress(pageUrl)
  if (address) remember("returnAddress", JSON.stringify(address))
}

/** Tells the app that the sign-in was given up, the way the protocol says it. */
export const returnToAppUrl = (pageUrl: string) => {
  const stored = recall("returnAddress")
  const address =
    (isEmailLink(pageUrl) ? undefined : readReturnAddress(pageUrl)) ??
    (stored ? (JSON.parse(stored) as ReturnAddress) : undefined)
  if (!address || !isOurApp(address.redirectUri)) return undefined
  const { redirectUri, state } = address
  const issuer = /^.*\/realms\/[^/?#]+/.exec(pageUrl)?.[0]
  const answer = new URLSearchParams({
    error: "access_denied",
    state,
    ...(issuer && { iss: issuer }),
  })
  return `${redirectUri}${redirectUri.includes("?") ? "&" : "?"}${answer}`
}
