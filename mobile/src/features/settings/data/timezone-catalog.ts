import { zoneOffsetMinutes } from "@/features/calendar/data/day-key"

import { GENERATED_TIMEZONE_CATALOG } from "./timezone-catalog.generated"

export type TimezoneCatalogLocale = "en" | "fr"

export interface TimezoneCatalogRecord {
  readonly id: string
  readonly alternativeName?: string
  readonly countryCode?: string
  readonly countryName?: string
  readonly mainCities: readonly string[]
  readonly labels: Readonly<
    Record<
      TimezoneCatalogLocale,
      Readonly<{ exemplarCity?: string; territory?: string }>
    >
  >
}

const catalog = GENERATED_TIMEZONE_CATALOG as readonly TimezoneCatalogRecord[]
let recordsByIdCache: Map<string, TimezoneCatalogRecord> | undefined
const runtimeSupport = new Map<string, boolean>()

function getRecordsById(): Map<string, TimezoneCatalogRecord> {
  if (recordsByIdCache === undefined) {
    recordsByIdCache = new Map(catalog.map((record) => [record.id, record]))
  }
  return recordsByIdCache
}

export const TIMEZONE_CATALOG: readonly TimezoneCatalogRecord[] = catalog

export function getTimezoneRecord(
  identifier: string,
): TimezoneCatalogRecord | undefined {
  return getRecordsById().get(identifier)
}

export function hasTimezoneRecord(identifier: string): boolean {
  return getRecordsById().has(identifier)
}

function readableIdentifier(identifier: string): string {
  return identifier.split("/").at(-1)!.replaceAll("_", " ")
}

export function getTimezoneCityLabel(
  record: TimezoneCatalogRecord,
  locale: TimezoneCatalogLocale,
): string {
  // mainCities lists the country's largest cities, not the zone's own city
  // (Europe/Amsterdam's first is Rotterdam), so it never names the zone.
  return record.labels[locale].exemplarCity ?? readableIdentifier(record.id)
}

export function getTimezoneTerritoryLabel(
  record: TimezoneCatalogRecord,
  locale: TimezoneCatalogLocale,
): string | undefined {
  return record.labels[locale].territory ?? record.countryName
}

export function isTimezoneRuntimeSupported(identifier: string): boolean {
  const cached = runtimeSupport.get(identifier)
  if (cached !== undefined) return cached
  let supported = false
  try {
    new Intl.DateTimeFormat("en", { timeZone: identifier }).format(0)
    supported = true
  } catch {
    supported = false
  }
  runtimeSupport.set(identifier, supported)
  return supported
}

export function clearTimezoneRuntimeSupportCache(): void {
  runtimeSupport.clear()
}

export function formatTimezoneOffset(
  identifier: string,
  instant: Date,
): string | undefined {
  if (!isTimezoneRuntimeSupported(identifier)) return undefined
  const offsetMinutes = zoneOffsetMinutes(instant, identifier)
  const sign = offsetMinutes < 0 ? "−" : "+"
  const absolute = Math.abs(offsetMinutes)
  return `UTC${sign}${String(Math.floor(absolute / 60)).padStart(2, "0")}:${String(absolute % 60).padStart(2, "0")}`
}

export function normalizeTimezoneSearch(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLocaleLowerCase("en")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .replace(/\s+/g, " ")
}

interface IndexedRecord {
  readonly record: TimezoneCatalogRecord
  readonly fields: readonly string[]
  readonly haystack: string
  readonly normalizedId: string
  readonly sortKeys: Readonly<Record<TimezoneCatalogLocale, string>>
}

function localeSortKey(
  record: TimezoneCatalogRecord,
  locale: TimezoneCatalogLocale,
): string {
  return normalizeTimezoneSearch(
    `${getTimezoneTerritoryLabel(record, locale) ?? ""} ${getTimezoneCityLabel(record, locale)} ${record.id}`,
  )
}

interface SearchIndex {
  readonly byLocale: Readonly<
    Record<TimezoneCatalogLocale, readonly IndexedRecord[]>
  >
}

let cachedSearchIndex: SearchIndex | undefined

function getSearchIndex(): SearchIndex {
  if (cachedSearchIndex !== undefined) return cachedSearchIndex
  const entries: IndexedRecord[] = catalog.map((record) => {
    const fields = [
      record.id,
      ...record.id.split("/"),
      record.alternativeName,
      ...record.mainCities,
      record.countryName,
      record.labels.en.exemplarCity,
      record.labels.fr.exemplarCity,
      record.labels.en.territory,
      record.labels.fr.territory,
    ]
      .filter((value): value is string => Boolean(value))
      .map(normalizeTimezoneSearch)
    return {
      record,
      fields,
      haystack: fields.join(" "),
      normalizedId: normalizeTimezoneSearch(record.id),
      sortKeys: {
        en: localeSortKey(record, "en"),
        fr: localeSortKey(record, "fr"),
      },
    }
  })
  const sortForLocale = (locale: TimezoneCatalogLocale): IndexedRecord[] =>
    entries
      .slice()
      .sort(
        (a, b) =>
          a.sortKeys[locale].localeCompare(b.sortKeys[locale]) ||
          a.record.id.localeCompare(b.record.id),
      )
  cachedSearchIndex = {
    byLocale: {
      en: sortForLocale("en"),
      fr: sortForLocale("fr"),
    },
  }
  return cachedSearchIndex
}

function matchScore(entry: IndexedRecord, normalizedQuery: string): number {
  if (entry.normalizedId === normalizedQuery) return 0
  if (entry.fields.includes(normalizedQuery)) return 1
  if (entry.fields.some((field) => field.startsWith(normalizedQuery))) return 2
  return 3
}

export function searchTimezones(
  query: string,
  locale: TimezoneCatalogLocale,
  pinnedIdentifier?: string,
): readonly TimezoneCatalogRecord[] {
  const ordered = getSearchIndex().byLocale[locale]
  const normalizedQuery = normalizeTimezoneSearch(query)
  if (!normalizedQuery) {
    const records = ordered.map(({ record }) => record)
    if (pinnedIdentifier) {
      const pinnedIndex = records.findIndex(
        (record) => record.id === pinnedIdentifier,
      )
      if (pinnedIndex > 0) records.unshift(...records.splice(pinnedIndex, 1))
    }
    return records
  }
  const queryTokens = normalizedQuery.split(" ").filter(Boolean)
  // `ordered` is already sorted by locale sortKey + id, so partitioning matches
  // into the 4 score buckets preserves the exact tie-break order in O(N) with
  // zero repeated localeCompare or score() calls.
  const buckets: [
    TimezoneCatalogRecord[],
    TimezoneCatalogRecord[],
    TimezoneCatalogRecord[],
    TimezoneCatalogRecord[],
  ] = [[], [], [], []]
  for (const entry of ordered) {
    if (!queryTokens.every((token) => entry.haystack.includes(token))) continue
    buckets[matchScore(entry, normalizedQuery)]!.push(entry.record)
  }
  return [...buckets[0], ...buckets[1], ...buckets[2], ...buckets[3]]
}
