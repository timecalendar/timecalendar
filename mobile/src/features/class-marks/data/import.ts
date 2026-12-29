import { normalizeSubjectKey } from "@timecalendar/client-core/subjects"

import {
  eq,
  importedTexts,
  type StudentEdit,
  type Transaction,
  writeDeviceData,
} from "@/db"
import { loadTimetable } from "@/features/event-checklists/data/timetable"
import { getString, isStringArray, STORAGE_KEYS } from "@/storage"

import { markSubject, markUid } from "./edits"
import { placeMarks, readMarkRows } from "./match"
import type { HiddenEventsSet } from "./types"

// The hidden classes of the old app arrive as one text, which the import of its data saves
// as it was (`legacy-migration/data/preferences.ts`). It becomes marks here, once: a class
// that the student shows again later stays shown.

const { hiddenEvents } = STORAGE_KEYS

/** Null when nothing can be read. One damaged list does not take the other away. */
function readText(): HiddenEventsSet | null {
  const listOf = (value: unknown) => (isStringArray(value) ? value : null)
  try {
    const parsed = JSON.parse(getString(hiddenEvents) ?? "null") as Record<
      keyof HiddenEventsSet,
      unknown
    > | null
    const uids = listOf(parsed?.uidHiddenEvents)
    const titles = listOf(parsed?.namedHiddenEvents)
    return uids || titles
      ? { uidHiddenEvents: uids ?? [], namedHiddenEvents: titles ?? [] }
      : null
  } catch {
    return null
  }
}

const wasImported = (tx: Transaction): boolean =>
  tx
    .select({ storageKey: importedTexts.storageKey })
    .from(importedTexts)
    .where(eq(importedTexts.storageKey, hiddenEvents))
    .get() !== undefined

function editsOf(tx: Transaction, text: HiddenEventsSet): StudentEdit[] {
  const rows = readMarkRows(tx)
  const uids = text.uidHiddenEvents
  const placed = uids.length > 0 ? placeMarks(rows, loadTimetable(tx)) : null
  const hidden = { hidden: true } as const
  return [
    ...uids.flatMap((uid) => markUid(rows, placed!, uid, hidden) ?? []),
    ...text.namedHiddenEvents.flatMap((title) =>
      markSubject(rows, normalizeSubjectKey(title), hidden, title.trim()),
    ),
  ]
}

/** Marks the classes that the old app hid. */
export function importOldMarks(tx: Transaction): void {
  if (wasImported(tx)) return
  const text = readText()
  if (!text) return
  writeDeviceData(editsOf(tx, text), { tx })
  tx.insert(importedTexts)
    .values({ storageKey: hiddenEvents, importedAt: new Date().toISOString() })
    .run()
}
