const TOKEN_RE = /^[A-Za-z0-9_-]{6,128}$/

export const isValidCalendarToken = (token: string) => TOKEN_RE.test(token)
