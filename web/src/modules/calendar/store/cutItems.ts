import { normalizeSubjectKey } from "@timecalendar/client-core/subjects"
import { cutClassId } from "../business/classId"
import { cutTitle } from "../business/longTitles"
import type { CalendarEventData } from "../types"
import { classMarkKey, type WorkspaceRows } from "./workspaceRows"
import type { WorkspaceTransaction } from "./workspaceWriter"

// Titles and ids above 300 characters used to be cut before they were saved, so
// a subject customised then has the key of a cut title, and an exam mark the one
// of a cut id. It follows the whole text only when a single one matches: two
// different texts can be the same once cut, and then nothing tells which one the
// student meant.

type CutTable = "subjects" | "classMarks"

type CutKind<T extends CutTable> = {
  fields: readonly (keyof WorkspaceRows[T] & string)[]
  textOf: (event: CalendarEventData) => string
  cut: (text: string) => string
  keyOf: (text: string) => string
  isCut: (item: WorkspaceRows[T]) => boolean
  /** The item under its whole text. */
  create: (key: string, text: string) => WorkspaceRows[T]
}

const KINDS: { [T in CutTable]: CutKind<T> } = {
  subjects: {
    fields: ["title", "color", "emoji", "note", "exam"],
    textOf: (event) => event.title,
    cut: cutTitle,
    keyOf: normalizeSubjectKey,
    isCut: ({ key }) => key.endsWith("…"),
    create: (key, rawTitle) => ({ key, rawTitle }),
  },
  classMarks: {
    fields: ["exam"],
    textOf: (event) => event.uid,
    cut: cutClassId,
    keyOf: classMarkKey,
    isCut: ({ uid }) => uid.endsWith("…"),
    create: (key, uid) => ({ key, uid }),
  },
}

/** Finds the only whole item that a cut one can come from, by its key. */
async function readWholeItems<T extends CutTable>(
  tx: WorkspaceTransaction,
  { textOf, cut, keyOf, create }: CutKind<T>,
) {
  const stillCut = new Set<string>()
  const whole = new Map<string, Map<string, string>>()
  const timetables = await tx.all("timetables")
  const texts = new Set(timetables.flatMap(({ events }) => events.map(textOf)))
  for (const text of texts) {
    if (text.trimEnd().endsWith("…")) stillCut.add(keyOf(text))
    const short = cut(text)
    if (short === text.trim()) continue
    const cutKey = keyOf(short)
    const matches = whole.get(cutKey) ?? new Map<string, string>()
    whole.set(cutKey, matches.set(keyOf(text), text))
  }
  return (cutKey: string): WorkspaceRows[T] | null => {
    const [match, other] = whole.get(cutKey) ?? []
    // A calendar not refreshed yet still has the cut text.
    if (!match || other || stillCut.has(cutKey)) return null
    return { ...create(...match), cutKey }
  }
}

/** The item that took the place of `item`, whose text was cut, or `item`. */
export const movedItem = async <T extends CutTable>(
  tx: WorkspaceTransaction,
  table: T,
  item: WorkspaceRows[T],
): Promise<WorkspaceRows[T]> =>
  (await tx.all(table)).find(({ cutKey }) => cutKey === item.key) ?? item

/**
 * The item to edit for `item`, which comes from the screen: the whole text can
 * have arrived since it was shown.
 */
export async function wholeItem<T extends CutTable>(
  tx: WorkspaceTransaction,
  table: T,
  item: WorkspaceRows[T],
): Promise<WorkspaceRows[T]> {
  const kind = KINDS[table]
  const moved = await movedItem(tx, table, item)
  if (moved !== item || !kind.isCut(item)) return moved
  return (await readWholeItems(tx, kind))(item.key) ?? item
}

async function follow<T extends CutTable>(tx: WorkspaceTransaction, table: T) {
  const kind = KINDS[table]
  const items = (await tx.all(table)).filter(
    (item) => kind.isCut(item) && kind.fields.some((field) => item[field]),
  )
  if (items.length === 0) return
  const wholeOf = await readWholeItems(tx, kind)
  for (const item of items) {
    const whole = wholeOf(item.key)
    if (!whole) continue
    const target = await tx.get(table, whole.key)
    const moved: Partial<WorkspaceRows[T]> = {}
    const emptied: Partial<WorkspaceRows[T]> = {}
    for (const field of kind.fields) {
      if (!item[field]) continue
      Object.assign(emptied, { [field]: null })
      // `null` was cleared by the student since: it stays so.
      if (target?.[field] === undefined)
        Object.assign(moved, { [field]: item[field] })
    }
    Object.assign(moved, { cutKey: item.key })
    await tx.set(table, whole.key, moved, whole)
    await tx.set(table, item.key, emptied)
  }
}

/**
 * Moves what was saved under a cut title or id to the whole one, when it is
 * sure.
 */
export async function followCutItems(tx: WorkspaceTransaction) {
  await follow(tx, "subjects")
  await follow(tx, "classMarks")
}
