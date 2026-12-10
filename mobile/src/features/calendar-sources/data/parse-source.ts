import type { ScannedCalendarSource } from "./types"
import { normalizeCalendarUrl } from "./validate-url"

// Pure parser of the raw scanned QR string into a typed ScannedCalendarSource —
// the golden-path `data/`-is-a-pure-seam rule (ADR 014): no camera, no t(), no
// backend. Mirrors the Flutter passthrough (`QrCodeResult.url =
// barcode.rawValue`): a QR encodes a raw string treated as a calendar URL, so we
// validate "is an http(s)/webcal(s) URL" only — NOT an iCal-specific shape
// (`POST /calendars` is the real validator; ADR 017).
//
// Validation and webcal(s) → https normalization are the SAME rules manual
// entry uses (normalizeCalendarUrl, G3-M5), so a URL accepted by one route is
// accepted by the other. A non-URL value (a contact card, a random string) →
// null so the screen reports "not a calendar QR" rather than feeding garbage to
// the create flow.
export function parseScannedSource(raw: string): ScannedCalendarSource | null {
  const normalized = normalizeCalendarUrl(raw)
  return normalized.kind === "valid" ? { url: normalized.url } : null
}
