const TOKEN_RE = /^[A-Za-z0-9_-]{6,128}$/
const SHARE_PATH_RE = /(?:^|\/)c\/([A-Za-z0-9_-]{6,128})\/?$/

export const isValidCalendarToken = (token: string) => TOKEN_RE.test(token)

const pathOf = (value: string) => {
  try {
    return new URL(value).pathname
  } catch {
    // Not absolute: a path such as `/c/<token>` or `timecalendar.app/c/<token>`.
    return value.split(/[?#]/)[0] ?? ""
  }
}

/**
 * The calendar token of a share link (`https://…/c/<token>`, `/c/<token>`) or
 * of a raw token; null for anything else.
 */
export function extractCalendarToken(input: string): string | null {
  const value = input.trim()
  if (!value) return null
  if (TOKEN_RE.test(value)) return value
  return SHARE_PATH_RE.exec(pathOf(value))?.[1] ?? null
}
