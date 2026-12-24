import {
  normalizeSubjectKey,
  type SubjectKey,
} from "@timecalendar/client-core/subjects"

import {
  eq,
  importedTexts,
  type StudentEdit,
  type Transaction,
  writeDeviceData,
  writeStudentEdits,
} from "@/db"
import {
  loadTimetable,
  type StudentTimetable,
} from "@/features/event-checklists/data/timetable"
import { getString, isStringArray, STORAGE_KEYS } from "@/storage"

import { clearFormerMarks, findTitle, markSubject, markUid } from "./edits"
import {
  type MarkRows,
  type PlacedMarks,
  placeMarks,
  readMarkRows,
} from "./match"
import type { Marks } from "./types"

// The marks of the versions before, and of the old app, are two texts. They are read
// here and nowhere else, and nothing writes or removes them: a phone that goes back to
// the version before finds its marks. That version can then change them, so each start
// compares a text with what was read last, and applies the difference only.

interface List {
  name: string
  /** The ids of classes, the titles of subjects, or the keys of subjects. */
  of: "class" | "subject" | "subjectKey"
  marks: Marks
}

const TEXTS: readonly { storageKey: string; lists: readonly List[] }[] = [
  {
    storageKey: STORAGE_KEYS.hiddenEvents,
    lists: [
      { name: "uidHiddenEvents", of: "class", marks: { hidden: true } },
      { name: "namedHiddenEvents", of: "subject", marks: { hidden: true } },
    ],
  },
  {
    // An id in both lists is an exam: "forced" is read first, so it is written last.
    storageKey: STORAGE_KEYS.examOverrides,
    lists: [
      { name: "dismissedUids", of: "class", marks: { exam: "dismissed" } },
      { name: "forcedUids", of: "class", marks: { exam: "forced" } },
      {
        name: "dismissedSubjects",
        of: "subjectKey",
        marks: { exam: "dismissed" },
      },
      { name: "forcedSubjects", of: "subjectKey", marks: { exam: "forced" } },
    ],
  },
]

/** The lists of a text that can be read, by name. A damaged one is not empty. */
type Known = Record<string, string[]>

function readLists(text: string, lists: readonly List[]): Known {
  try {
    const parsed = JSON.parse(text) as Record<string, unknown> | null
    return Object.fromEntries(
      lists.flatMap(({ name }) => {
        const list = parsed?.[name]
        return isStringArray(list) ? [[name, list]] : []
      }),
    )
  } catch {
    return {}
  }
}

interface Difference {
  list: List
  removed: string[]
  added: string[]
  /** This list was never read before. */
  isFirst: boolean
}

function compare(
  list: List,
  before: string[] | undefined,
  now: string[] | undefined,
): Difference | null {
  if (now === undefined) return null
  // Two spellings of a title are one subject: it stays while one of them does. A key is
  // used as it is: the key of a key can be the one of another subject.
  const idOf = (entry: string) =>
    list.of === "subjectKey"
      ? entry
      : list.of === "subject"
        ? normalizeSubjectKey(entry)
        : entry.trim()
  const idsBefore = new Set(before?.map(idOf))
  const idsNow = new Set(now.map(idOf))
  const removed = (before ?? []).filter((entry) => !idsNow.has(idOf(entry)))
  const added = now.filter((entry) => !idsBefore.has(idOf(entry)))
  return removed.length + added.length > 0
    ? { list, removed, added, isFirst: before === undefined }
    : null
}

const cleared = ({ hidden }: Marks): Marks =>
  hidden === undefined ? { exam: null } : { hidden: null }

/** What is in the database while the texts are read. */
interface Present {
  rows: MarkRows
  /** The timetable is read once, and only when a class has to be found. */
  place: () => PlacedMarks
}

function openPresent(tx: Transaction): { read: () => Present } {
  let timetable: StudentTimetable | undefined
  return {
    read() {
      const rows = readMarkRows(tx)
      let placed: PlacedMarks | undefined
      return {
        rows,
        place: () =>
          (placed ??= placeMarks(rows, (timetable ??= loadTimetable(tx)))),
      }
    },
  }
}

function editsOf(
  { rows, place }: Present,
  difference: Difference,
  change: "added" | "removed",
): StudentEdit[] {
  const { list } = difference
  const marks = change === "added" ? list.marks : cleared(list.marks)
  return difference[change].flatMap((entry) => {
    if (list.of === "class")
      return [
        ...(change === "removed"
          ? clearFormerMarks(place(), entry, marks)
          : []),
        ...(markUid(rows, place(), entry, marks) ?? []),
      ]
    if (list.of === "subject")
      return markSubject(rows, normalizeSubjectKey(entry), marks, entry.trim())
    const key = entry as SubjectKey
    return markSubject(rows, key, marks, findTitle(place(), key))
  })
}

function importText(
  tx: Transaction,
  { storageKey, lists }: (typeof TEXTS)[number],
  present: ReturnType<typeof openPresent>,
): void {
  const text = getString(storageKey)
  const row = tx
    .select({ content: importedTexts.content })
    .from(importedTexts)
    .where(eq(importedTexts.storageKey, storageKey))
    .get()
  const before: Known = row ? readLists(row.content, lists) : {}
  // No text yet: what an older version writes there later is an edit of the student.
  const nothingYet = () =>
    row ? {} : Object.fromEntries(lists.map(({ name }) => [name, []]))
  const now: Known = text === undefined ? nothingYet() : readLists(text, lists)
  const content = JSON.stringify({ ...before, ...now })
  if (row ? content === row.content : Object.keys(now).length === 0) return

  const differences = lists.flatMap(
    (list) => compare(list, before[list.name], now[list.name]) ?? [],
  )
  const apply = (difference: Difference, change: "added" | "removed") => {
    if (difference[change].length === 0) return
    const edits = editsOf(present.read(), difference, change)
    if (difference.isFirst) writeDeviceData(edits, { tx })
    else writeStudentEdits(edits, { tx })
  }
  // An id that went from one list to another leaves the first one, then joins.
  for (const difference of differences) apply(difference, "removed")
  for (const difference of differences) apply(difference, "added")

  const imported = { content, importedAt: new Date().toISOString() }
  tx.insert(importedTexts)
    .values({ storageKey, ...imported })
    .onConflictDoUpdate({ target: importedTexts.storageKey, set: imported })
    .run()
}

/** Applies what changed in the old texts since the last time. */
export function importOldMarks(tx: Transaction): void {
  const present = openPresent(tx)
  for (const text of TEXTS) importText(tx, text, present)
}
