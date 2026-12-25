// iCal links pasted by students: `webcal://` is the same feed over HTTPS.

/**
 * What a student pasted, ready to send. The API repairs a link with spaces or
 * without "https", so it receives the text as it is.
 */
export const cleanPastedLink = (pasted: string) =>
  pasted.trim().replace(/^webcals?:\/\//i, "https://")

/** An http(s) iCal URL; `webcal://` is read as `https://`. */
export function normalizeIcalUrl(input: string): string | null {
  const trimmed = input.trim()
  if (!trimmed || trimmed.length > 2048) return null
  const candidate = trimmed.replace(/^webcals?:\/\//i, "https://")
  let url: URL
  try {
    url = new URL(candidate)
  } catch {
    return null
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") return null
  if (!url.hostname || url.username || url.password) return null
  return url.toString()
}
