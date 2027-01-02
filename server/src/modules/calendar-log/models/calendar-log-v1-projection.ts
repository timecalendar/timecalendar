import { CalendarLogV1 } from "modules/calendar-log/models/dto/calendar-log-v1.dto"
import { CalendarChangeGet } from "modules/calendar-log/models/dto/calendar-change-get.dto"
import { CalendarLogEventGet } from "modules/calendar-log/models/dto/calendar-log-event-get.dto"
import { CalendarChangedItem } from "modules/calendar-log/models/dto/calendar-changed-item.dto"

export const MAX_FRAGMENT_BYTES = 256_000

type AtomicChange =
  | { kind: "new"; value: CalendarLogEventGet }
  | { kind: "changed"; value: CalendarChangedItem }
  | { kind: "old"; value: CalendarLogEventGet }

export interface CalendarLogV1Fragment {
  item: CalendarLogV1
  /** Zero-based position of the first atomic change in this fragment. */
  startOffset: number
  /** Exclusive atomic-change position immediately after this fragment. */
  endOffset: number
  /** Whether this single-entry fragment necessarily exceeds the target. */
  oversized: boolean
}

export interface CalendarLogV1Projection {
  fragments: CalendarLogV1Fragment[]
  totalEntries: number
  oversizedAtomicEntries: number
}

export type FragmentSerialization = {
  json: string
  bytes: number
}

const fragmentSerializationStore = new WeakMap<
  CalendarLogV1Fragment,
  FragmentSerialization
>()

export const getFragmentSerialization = (
  fragment: CalendarLogV1Fragment,
): FragmentSerialization => {
  const cached = fragmentSerializationStore.get(fragment)
  if (cached) return cached
  const json = JSON.stringify(fragment.item)
  const entry = { json, bytes: Buffer.byteLength(json, "utf8") }
  fragmentSerializationStore.set(fragment, entry)
  return entry
}

const attachSerialization = (
  fragment: CalendarLogV1Fragment,
  json: string,
  bytes: number,
): CalendarLogV1Fragment => {
  fragmentSerializationStore.set(fragment, { json, bytes })
  return fragment
}

const emptyChange = (): CalendarChangeGet => ({
  newItems: [],
  changedItems: [],
  oldItems: [],
})

const atomicChanges = (item: CalendarLogV1): AtomicChange[] => {
  const { newItems, changedItems, oldItems } = item.calendarChange
  const total = newItems.length + changedItems.length + oldItems.length
  const out = new Array<AtomicChange>(total)
  let k = 0
  for (let i = 0; i < newItems.length; i++) {
    out[k++] = { kind: "new", value: newItems[i] }
  }
  for (let i = 0; i < changedItems.length; i++) {
    out[k++] = { kind: "changed", value: changedItems[i] }
  }
  for (let i = 0; i < oldItems.length; i++) {
    out[k++] = { kind: "old", value: oldItems[i] }
  }
  return out
}

const append = (change: CalendarChangeGet, atomic: AtomicChange) => {
  switch (atomic.kind) {
    case "new":
      change.newItems.push(atomic.value)
      return
    case "changed":
      change.changedItems.push(atomic.value)
      return
    case "old":
      change.oldItems.push(atomic.value)
  }
}

const FRAGMENT_RANK_WIDTH = Number.MAX_SAFE_INTEGER.toString(16).length

const uuidPredecessor = (sourceId: string): string => {
  const value = BigInt(`0x${sourceId.replace(/-/g, "")}`) - BigInt(1)
  const hex = value.toString(16).padStart(32, "0")
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(
    12,
    16,
  )}-${hex.slice(16, 20)}-${hex.slice(20)}`
}

const fragmentId = (
  sourceId: string,
  predecessor: string,
  fragmentIndex: number,
): string =>
  fragmentIndex === 0
    ? sourceId
    : `${predecessor}z${(
        BigInt(Number.MAX_SAFE_INTEGER) - BigInt(fragmentIndex)
      )
        .toString(16)
        .padStart(FRAGMENT_RANK_WIDTH, "0")}`

const fragmentItem = (
  source: CalendarLogV1,
  id: string,
  calendarChange: CalendarChangeGet,
): CalendarLogV1 => Object.assign({}, source, { id, calendarChange })

export const serializedJsonBytes = (value: unknown): number =>
  Buffer.byteLength(JSON.stringify(value), "utf8")

const collectionLength = (
  change: CalendarChangeGet,
  kind: AtomicChange["kind"],
): number => {
  switch (kind) {
    case "new":
      return change.newItems.length
    case "changed":
      return change.changedItems.length
    case "old":
      return change.oldItems.length
  }
}

/**
 * Projects one already-token-free v1 item into deterministic valid fragments.
 * Boundaries are computed from the complete source every time, so ids and
 * offsets do not depend on which page happens to request them.
 */
export const projectCalendarLogV1 = (
  source: CalendarLogV1,
): CalendarLogV1Projection => {
  const totalEntries =
    source.calendarChange.newItems.length +
    source.calendarChange.changedItems.length +
    source.calendarChange.oldItems.length

  if (totalEntries === 0) {
    const serializedJson = JSON.stringify(source)
    return {
      fragments: [
        attachSerialization(
          {
            item: source,
            startOffset: 0,
            endOffset: 0,
            oversized: false,
          },
          serializedJson,
          Buffer.byteLength(serializedJson, "utf8"),
        ),
      ],
      totalEntries: 0,
      oversizedAtomicEntries: 0,
    }
  }

  if (totalEntries <= 250) {
    const serializedJson = JSON.stringify(source)
    const sourceBytes = Buffer.byteLength(serializedJson, "utf8")
    if (sourceBytes <= MAX_FRAGMENT_BYTES) {
      return {
        fragments: [
          attachSerialization(
            {
              item: source,
              startOffset: 0,
              endOffset: totalEntries,
              oversized: false,
            },
            serializedJson,
            sourceBytes,
          ),
        ],
        totalEntries,
        oversizedAtomicEntries: 0,
      }
    }
  }

  const entries = atomicChanges(source)
  const fragments: CalendarLogV1Fragment[] = []
  let predecessor: string | null = null
  let change = emptyChange()
  let item = fragmentItem(source, source.id, change)
  let startOffset = 0
  let oversizedAtomicEntries = 0
  const baseEmptyBytes = serializedJsonBytes(item)
  const subsequentEmptyBytes = baseEmptyBytes + 1 + FRAGMENT_RANK_WIDTH
  let currentBytes = baseEmptyBytes

  let newJsons: string[] = []
  let changedJsons: string[] = []
  let oldJsons: string[] = []
  const envelopeMeta = (id: string) => {
    const prefix = JSON.stringify({
      id,
      calendarId: source.calendarId,
      calendarName: source.calendarName,
      createdAt: source.createdAt,
      updatedAt: source.updatedAt,
    })
    return prefix.slice(0, -1)
  }

  const finish = (endOffset: number) => {
    const oversized = currentBytes > MAX_FRAGMENT_BYTES
    if (oversized) oversizedAtomicEntries += 1
    const serializedJson = `${envelopeMeta(
      item.id,
    )},"calendarChange":{"newItems":[${newJsons.join(
      ",",
    )}],"changedItems":[${changedJsons.join(",")}],"oldItems":[${oldJsons.join(
      ",",
    )}]}}`
    fragments.push(
      attachSerialization(
        {
          item,
          startOffset,
          endOffset,
          oversized,
        },
        serializedJson,
        Buffer.byteLength(serializedJson, "utf8"),
      ),
    )
    if (endOffset < entries.length) {
      if (predecessor === null) predecessor = uuidPredecessor(source.id)
      startOffset = endOffset
      change = emptyChange()
      newJsons = []
      changedJsons = []
      oldJsons = []
      item = fragmentItem(
        source,
        fragmentId(source.id, predecessor, fragments.length),
        change,
      )
      currentBytes = subsequentEmptyBytes
    }
  }

  for (let index = 0; index < entries.length; index++) {
    const entry = entries[index]
    const valueJson = JSON.stringify(entry.value)
    const valueBytes = Buffer.byteLength(valueJson, "utf8")
    const entryBytes =
      valueBytes + (collectionLength(change, entry.kind) > 0 ? 1 : 0)
    if (index > startOffset && currentBytes + entryBytes > MAX_FRAGMENT_BYTES) {
      finish(index)
    }
    append(change, entry)
    if (entry.kind === "new") newJsons.push(valueJson)
    else if (entry.kind === "changed") changedJsons.push(valueJson)
    else oldJsons.push(valueJson)
    currentBytes +=
      valueBytes + (collectionLength(change, entry.kind) > 1 ? 1 : 0)
  }
  finish(entries.length)

  if (fragments.length === 1 && !fragments[0].oversized) {
    fragments[0].item = source
  }

  return {
    fragments,
    totalEntries: entries.length,
    oversizedAtomicEntries,
  }
}
