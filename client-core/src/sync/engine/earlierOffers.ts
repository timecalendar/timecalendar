import {
  type Fields,
  type Instant,
  isKnownKind,
  type Json,
  KINDS,
  type LocalRecord,
  type OfferedText,
} from "../contract"
import { getDerivedId } from "./derivedIds"
import { isSame, keyOf } from "./rows"

// After a restore of the server, an item that this device offers back may live
// again, then be deleted once more with another text. The line does not say
// where its text comes from: it may be the only copy of what was typed here. So
// both texts stay (D02), and the earlier one gets an id of its own.

const getTextNames = (kind: string): readonly string[] =>
  isKnownKind(kind) ? KINDS[kind].offeredBack : []

const isEmpty = (value: Json | undefined) =>
  value === undefined || value === null || value === ""

/** It has a text that the newer one does not show. */
const isOtherText = ({ kind, fields }: LocalRecord, newer: Fields): boolean =>
  getTextNames(kind).some(
    (name) => !isEmpty(fields[name]) && !isSame(fields[name], newer[name]),
  )

/** The order of the names in an object is not the same on every device. */
const sortNames = (value: Json | undefined) =>
  typeof value === "object" && value !== null
    ? Object.entries(value).sort(([a], [b]) => (a < b ? -1 : 1))
    : (value ?? null)

/** The same on every device that offers this text, like a restored id. */
const getEarlierId = ({ kind, record, fields }: LocalRecord): string =>
  getDerivedId(
    "earlier",
    kind,
    record,
    JSON.stringify(getTextNames(kind).map((name) => sortNames(fields[name]))),
  )

/**
 * The lines that take the place of `present`: the new one, and the earlier text
 * of its item in a line of its own. The earlier text of a task stays in the line
 * of its event, as one more task.
 */
export function offerOver(
  present: readonly OfferedText[],
  next: OfferedText,
  now: Instant,
): readonly OfferedText[] {
  const items = present.flatMap(({ kind, record, fields, tasks }) => [
    { kind, record, fields },
    ...tasks,
  ])
  const tasks = new Map(next.tasks.map((task) => [keyOf(task), task]))
  for (const task of next.tasks)
    for (const item of items) {
      if (keyOf(item) !== keyOf(task) || !isOtherText(item, task.fields))
        continue
      const { kind, fields } = item
      const earlier = { kind, record: getEarlierId(item), fields }
      tasks.set(keyOf(earlier), earlier)
    }
  const line = { ...next, tasks: [...tasks.values()] }
  const old = present.find((offer) => keyOf(offer) === keyOf(next))
  if (!old || !isOtherText(old, next.fields)) return [line]
  return [
    { ...old, record: getEarlierId(old), tasks: [] },
    { ...line, offeredAt: now, closed: false },
  ]
}
