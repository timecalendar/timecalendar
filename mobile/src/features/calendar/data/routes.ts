// The event route — pure routing logic shared by every screen that taps through
// to an event (home today/upcoming, the calendar grid + agenda, Activity, a
// notification tap). BOTH kinds open the UNIFIED event-details screen (ADR 024 /
// decision 4 — Flutter parity, both EventInterface open the same
// EventDetailsScreen with a checklist). The personal-event edit/delete flow is
// reached via an "Edit" header action on that details screen
// (relocate-don't-drop, superseding ADR 022's personal→form tap).
// The single source for "where does tapping an event go", so the home + calendar
// screens stay presentational and the routing contract is unit-tested.
//
// The destination no longer discriminates on the event's origin — the details
// screen resolves the kind itself from the uid (calendar_events vs.
// personal_events). If a future routing split re-appears (the ADR 024 revisit),
// this one helper is the place it goes.
//
// UID ENCODING (G3-C4). An iCal UID is an arbitrary RFC 5545 text value — ADE,
// Celcat, Hyperplanning and Exchange emit `/`, `?`, `#`, `%`, `+` freely
// (`event/12345@example.fr`). Interpolated raw, `/` splits the path (Unmatched
// Route) and `?`/`#` truncate it. `encodeURIComponent` alone is NOT enough:
// Expo Router decodes a param TWICE (once matching the path, again in
// `useLocalSearchParams`), so a UID holding a literal escape (`a%2Fb`) comes back
// mangled — its own object hrefs share the bug — and a `..` segment is
// normalized away by URL parsing. So a UID travels through a route in a
// `%`-free reversible form: every byte outside the unreserved set becomes `~XX`
// (UTF-8 hex), `~` itself included, and an all-dots UID escapes its dots. Both
// Expo decodes are then no-ops, and plain UIDs (`ev-1`, `abc@host`) — every
// existing deep link and test — stay byte-identical. Receivers read the param
// back with `eventUidFromParam`.

import { type Href } from "expo-router"

const ESCAPE = "~"

export function encodeRouteUid(uid: string): string {
  const encoded = encodeURIComponent(uid)
    // encodeURIComponent leaves `~` (our escape) and `!*'()` unescaped; `~` must
    // be escaped, the rest are path-safe and stay readable. `@` is path-safe too
    // (RFC 3986 pchar) and ubiquitous in UIDs, so it stays literal.
    .replaceAll(ESCAPE, "%7E")
    .replaceAll("%40", "@")
    .replaceAll("%", ESCAPE)
  // A `.` / `..` segment is resolved away by URL parsing — escape all-dot UIDs.
  return /^\.+$/.test(encoded)
    ? encoded.replaceAll(".", `${ESCAPE}2E`)
    : encoded
}

export function decodeRouteUid(encoded: string): string {
  try {
    return decodeURIComponent(encoded.replaceAll(ESCAPE, "%"))
  } catch {
    // Not produced by encodeRouteUid (a hand-typed dev deep link): take it as-is.
    return encoded
  }
}

/**
 * Read a uid route/search param back: normalizes Expo Router's
 * `string | string[]` param shape (first value wins) and reverses
 * `encodeRouteUid`. An absent or empty param reads as `undefined`.
 */
export function eventUidFromParam(
  param: string | string[] | undefined,
): string | undefined {
  const raw = Array.isArray(param) ? param[0] : param
  if (raw === undefined || raw === "") return undefined
  return decodeRouteUid(raw)
}

export function eventRoute(uid: string): Href {
  return `/event-details/${encodeRouteUid(uid)}`
}

/**
 * The personal-event form: create (no uid) or edit `uid`.
 * `origin: "event-details"` marks an edit opened from the event-details screen
 * (its Edit action), so a delete can unwind
 * past that (now dead) details screen too (G3-M10).
 */
export function personalEventFormRoute(
  uid?: string,
  options: { origin?: "event-details" } = {},
): Href {
  if (uid === undefined) return "/personal-event-form"
  const origin = options.origin === undefined ? "" : `&origin=${options.origin}`
  return `/personal-event-form?uid=${encodeRouteUid(uid)}${origin}`
}
