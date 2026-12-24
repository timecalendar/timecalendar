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
const recordsById = new Map(catalog.map((record) => [record.id, record]))
const runtimeSupport = new Map<string, boolean>()

export const TIMEZONE_CATALOG: readonly TimezoneCatalogRecord[] = catalog

export function getTimezoneRecord(
  identifier: string,
): TimezoneCatalogRecord | undefined {
  return recordsById.get(identifier)
}

export function hasTimezoneRecord(identifier: string): boolean {
  return recordsById.has(identifier)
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
  // Not toLocaleLowerCase("en"): same result, but much slower with Hermes on
  // Android, where the search index calls this thousands of times.
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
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

function indexRecord(record: TimezoneCatalogRecord): IndexedRecord {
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
}

let searchIndex: readonly IndexedRecord[] | undefined

// Built by the first search: the settings store loads this module at every
// start of the app, and most starts never open the time zone chooser.
function getSearchIndex(): readonly IndexedRecord[] {
  searchIndex ??= catalog.map(indexRecord)
  return searchIndex
}

export function searchTimezones(
  query: string,
  locale: TimezoneCatalogLocale,
  pinnedIdentifier?: string,
): readonly TimezoneCatalogRecord[] {
  const normalizedQuery = normalizeTimezoneSearch(query)
  const queryTokens = normalizedQuery.split(" ").filter(Boolean)
  const sorted = getSearchIndex()
    .filter(({ haystack }) =>
      queryTokens.every((token) => haystack.includes(token)),
    )
    .slice()
    .sort((a, b) => {
      if (normalizedQuery) {
        const score = (entry: IndexedRecord) =>
          entry.normalizedId === normalizedQuery
            ? 0
            : entry.fields.includes(normalizedQuery)
              ? 1
              : entry.fields.some((field) => field.startsWith(normalizedQuery))
                ? 2
                : 3
        const difference = score(a) - score(b)
        if (difference !== 0) return difference
      }
      return (
        a.sortKeys[locale].localeCompare(b.sortKeys[locale]) ||
        a.record.id.localeCompare(b.record.id)
      )
    })
  if (!normalizedQuery && pinnedIdentifier) {
    const pinnedIndex = sorted.findIndex(
      ({ record }) => record.id === pinnedIdentifier,
    )
    if (pinnedIndex > 0) sorted.unshift(...sorted.splice(pinnedIndex, 1))
  }
  return sorted.map(({ record }) => record)
}
