// The event route — pure routing logic shared by every screen that taps through
// to an event (home today/upcoming, the calendar grid + agenda). BOTH kinds now
// open the UNIFIED event-details screen (ADR 024 / decision 4 — Flutter parity,
// both EventInterface open the same EventDetailsScreen with a checklist). The
// personal-event edit/delete flow is reached via an "Edit" header action on that
// details screen (relocate-don't-drop, superseding ADR 022's personal→form tap).
// The single source for "where does tapping an event go", so the home + calendar
// screens stay presentational and the routing contract is unit-tested.
//
// The destination no longer discriminates on the event's origin — the details
// screen resolves the kind itself from the uid (calendar_events vs.
// personal_events). If a future routing split re-appears (the ADR 024 revisit),
// this one helper is the place it goes.

import { type Href } from "expo-router"

/**
 * iCal UIDs are feed-supplied and routinely carry `/`, `?`, `#`, `@` or `%`, so
 * the uid is percent-encoded into ONE path segment. Expo Router decodes it on
 * the way in (`useLocalSearchParams`), so the receiving screen reads it through
 * {@link eventUidFromParam} and never decodes again.
 */
export function eventRoute(uid: string): Href {
  return `/event-details/${encodeURIComponent(uid)}`
}

/**
 * The event uid from the `[uid]` route param. Expo Router has already decoded
 * the segment, so this only normalises the param shape: a second
 * `decodeURIComponent` would corrupt uids containing `%` (and throw on a lone
 * one). A repeated param keeps its first value; an empty one is no uid.
 */
export function eventUidFromParam(
  param: string | readonly string[] | undefined,
): string | undefined {
  const value = typeof param === "string" ? param : param?.[0]
  return value === undefined || value === "" ? undefined : value
}
