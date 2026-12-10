// The ONE calendar-URL normalizer both import routes share (QR scan and manual
// iCal entry, G3-M5): pure — no t(), no backend, no side effects. It is a UX
// pre-filter for immediate, accessible feedback; the server POST /calendars is
// the AUTHORITATIVE validator (a well-formed URL that isn't a real .ics still
// fails server-side → the create-error/retry path). Flutter has no client
// validation at all; this adds only enough that a typo or a non-URL QR payload
// gets feedback without a network round-trip, and that both routes accept and
// reject the same strings.
//
// Rules:
// - surrounding whitespace is trimmed; whitespace or a control character INSIDE
//   the URL is rejected (a pasted line break or a stray space is a broken URL,
//   not one to silently repair);
// - the scheme is matched case-insensitively: http, https, webcal, webcals;
// - webcal(s) is the read-only iCal subscription scheme, plain https by
//   convention. The server's generic fetch strategy rewrites `webcal:` to
//   `https:` itself and knows nothing of `webcals:`, so both are rewritten to
//   https here (ADR 017's one deliberate divergence from Flutter's verbatim
//   passthrough). http(s) keep their scheme, lower-cased;
// - only the scheme prefix is rewritten — the rest is passed through verbatim,
//   never re-serialized;
// - the result must parse with `new URL()` and name a non-empty host (an
//   empty authority, "https:///x", is rejected before parsing).
const SCHEME = /^(https?|webcals?):\/\//i

// Whitespace, or a C0/C1 control character (code-point check rather than a
// control-character regex class).
const hasWhitespaceOrControl = (value: string): boolean =>
  /\s/.test(value) ||
  Array.from(value).some((char) => {
    const code = char.codePointAt(0)!
    return code < 0x20 || (code >= 0x7f && code <= 0x9f)
  })

export type CalendarUrlNormalization =
  | Readonly<{ kind: "valid"; url: string }>
  | Readonly<{ kind: "empty" }>
  | Readonly<{ kind: "invalid" }>

export function normalizeCalendarUrl(raw: string): CalendarUrlNormalization {
  const trimmed = raw.trim()
  if (trimmed.length === 0) return { kind: "empty" }
  if (hasWhitespaceOrControl(trimmed)) return { kind: "invalid" }
  const scheme = SCHEME.exec(trimmed)
  if (scheme === null) return { kind: "invalid" }
  // "https:///x" would parse with "x" as its host (special schemes skip extra
  // slashes); an empty authority is a hostless URL, so reject it outright.
  const rest = trimmed.slice(scheme[0].length)
  if (rest.startsWith("/") || rest.startsWith("\\")) return { kind: "invalid" }
  const lower = scheme[1]!.toLowerCase()
  const canonical = lower.startsWith("webcal") ? "https" : lower
  const url = `${canonical}://${rest}`
  try {
    if (new URL(url).hostname.length === 0) return { kind: "invalid" }
  } catch {
    return { kind: "invalid" }
  }
  return { kind: "valid", url }
}

// The manual-entry form's view of a normalization: a localizable error KEY the
// screen maps to t(), or null when the URL is acceptable (mirrors
// personal-events/form/validate.ts).
export function icalUrlErrorKey(
  normalized: CalendarUrlNormalization,
): string | null {
  switch (normalized.kind) {
    case "empty":
      return "calendarSources.icalUrl.error.empty"
    case "invalid":
      return "calendarSources.icalUrl.error.invalid"
    case "valid":
      return null
  }
}

export function validateIcalUrl(raw: string): string | null {
  return icalUrlErrorKey(normalizeCalendarUrl(raw))
}
