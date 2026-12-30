import { createHash } from "node:crypto"
import slug from "slug"
import { FetcherCalendarEvent } from "modules/fetch/models/event.model"
import { EventTransformPipe } from "modules/fetch/pipes/event-transform-pipe"

/** RFC 4122 URL namespace UUID (`6ba7b811-9dad-11d1-80b4-00c04fd430c8`). */
const URL_NAMESPACE_BYTES = Buffer.from(
  "6ba7b8119dad11d180b400c04fd430c8",
  "hex",
)

const SLUG_CACHE_MAX_SIZE = 4_096
const slugCache = new Map<string, string>()

const cachedSlug = (prefix: string): string => {
  const cached = slugCache.get(prefix)
  if (cached !== undefined) return cached
  const computed = slug(prefix)
  if (slugCache.size >= SLUG_CACHE_MAX_SIZE) {
    const oldest = slugCache.keys().next()
    if (!oldest.done) slugCache.delete(oldest.value)
  }
  slugCache.set(prefix, computed)
  return computed
}

/** Native RFC 4122 v5 UUID under the URL namespace (byte-identical to `uuid.v5(value, v5.URL)`). */
const uuidV5Url = (value: string): string => {
  const digest = createHash("sha1")
    .update(URL_NAMESPACE_BYTES)
    .update(value, "utf8")
    .digest()
  digest[6] = (digest[6] & 0x0f) | 0x50
  digest[8] = (digest[8] & 0x3f) | 0x80
  const hex = digest.toString("hex", 0, 16)
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`
}

const generateUid = (event: FetcherCalendarEvent) => {
  const hash =
    event.title && event.start
      ? `${event.title}-${event.start.toISOString()}`
      : event.title
        ? event.title
        : event.start
          ? event.start.toISOString()
          : ""
  const uuid = uuidV5Url(hash)

  return event.title
    ? `${cachedSlug(event.title.substring(0, 10))}-${uuid}@timecalendar.app`
    : `${uuid}@timecalendar.app`
}

const generateUidPipe: EventTransformPipe = (event: FetcherCalendarEvent) =>
  event.uid ? event : { ...event, uid: generateUid(event) }

export default generateUidPipe
