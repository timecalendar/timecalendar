import { normalizeSubjectKey } from "@timecalendar/client-core/subjects"
import { cutClassId } from "../business/classId"
import { cutTitle } from "../business/longTitles"
import type { CalendarEventData } from "../types"
import {
  classMarkKey,
  type TimetableRow,
  type WorkspaceRows,
} from "./workspaceRows"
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
  /** The item under its whole text. */
  create: (key: string, text: string) => WorkspaceRows[T]
}

const SUBJECTS: CutKind<"subjects"> = {
  fields: ["title", "color", "emoji", "note", "exam"],
  textOf: (event) => event.title,
  cut: cutTitle,
  keyOf: normalizeSubjectKey,
  create: (key, rawTitle) => ({ key, rawTitle }),
}

const CLASS_MARKS: CutKind<"classMarks"> = {
  fields: ["exam"],
  textOf: (event) => event.uid,
  cut: cutClassId,
  keyOf: classMarkKey,
  create: (key, uid) => ({ key, uid }),
}

type Events = readonly Pick<TimetableRow, "token" | "events">[]

/** The whole texts that each cut one can come from, by key. */
function findWholeTexts<T extends CutTable>(
  { textOf, cut, keyOf }: CutKind<T>,
  timetables: Events,
) {
  const stillCut = new Set<string>()
  const whole = new Map<string, Map<string, string>>()
  const texts = new Set(timetables.flatMap(({ events }) => events.map(textOf)))
  for (const text of texts) {
    if (text.trimEnd().endsWith("…")) stillCut.add(keyOf(text))
    const short = cut(text)
    if (short === text.trim()) continue
    const cutKey = keyOf(short)
    const matches = whole.get(cutKey) ?? new Map<string, string>()
    whole.set(cutKey, matches.set(keyOf(text), text))
  }
  return { stillCut, whole }
}

async function follow<T extends CutTable>(
  tx: WorkspaceTransaction,
  table: T,
  kind: CutKind<T>,
  items: readonly WorkspaceRows[T][],
  timetables: Events,
) {
  const { stillCut, whole } = findWholeTexts(kind, timetables)
  for (const item of items) {
    // A calendar not refreshed yet still has the cut text.
    if (stillCut.has(item.key)) continue
    const matches = [...(whole.get(item.key) ?? [])]
    const [match] = matches
    if (!match || matches.length > 1) continue
    const [key, text] = match
    const target = await tx.get(table, key)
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
    await tx.set(table, key, moved, kind.create(key, text))
    await tx.set(table, item.key, emptied)
  }
}

/**
 * Moves what was saved under a cut title or id to the whole one, when it is
 * sure. `received` is newer than the saved timetables, and may not fit there.
 */
export async function followCutItems(
  tx: WorkspaceTransaction,
  received: Events = [],
) {
  const subjects = (await tx.all("subjects")).filter(
    (row) => row.key.endsWith("…") && SUBJECTS.fields.some((f) => row[f]),
  )
  const marks = (await tx.all("classMarks")).filter(
    (row) => row.uid.endsWith("…") && row.exam,
  )
  if (subjects.length === 0 && marks.length === 0) return

  const tokens = new Set(received.map(({ token }) => token))
  const saved = await tx.all("timetables")
  const timetables = [
    ...received,
    ...saved.filter(({ token }) => !tokens.has(token)),
  ]
  await follow(tx, "subjects", SUBJECTS, subjects, timetables)
  await follow(tx, "classMarks", CLASS_MARKS, marks, timetables)
}
