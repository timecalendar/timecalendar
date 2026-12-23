import {
  normalizeSubjectKey,
  type SubjectKey,
} from "@timecalendar/client-core/subjects"
import { cutTitle } from "../business/longTitles"
import type { SubjectRow } from "./workspaceRows"
import type { WorkspaceTransaction } from "./workspaceWriter"

// Titles above 300 characters used to be cut before they were saved, so a
// subject customised then has the key of a cut title. It follows the whole
// title only when a single one matches: two different titles can be the same
// once cut, and then nothing tells which one the student meant.

const FIELDS = ["title", "color", "emoji", "note", "exam"] as const

const isSet = (value: unknown) => value !== undefined && value !== null

const isCutSubject = (row: SubjectRow) =>
  row.key.endsWith("…") && FIELDS.some((field) => isSet(row[field]))

type LongTitles = Map<SubjectKey, Map<SubjectKey, string>>

/** Moves what was saved under a cut title to the whole one, when it is sure. */
export async function followCutSubjects(tx: WorkspaceTransaction) {
  const cutSubjects = (await tx.all("subjects")).filter(isCutSubject)
  if (cutSubjects.length === 0) return

  const shownKeys = new Set<string>()
  const longTitles: LongTitles = new Map()
  for (const { events } of await tx.all("timetables")) {
    for (const title of new Set(events.map((event) => event.title))) {
      const key = normalizeSubjectKey(title)
      shownKeys.add(key)
      const cut = cutTitle(title)
      if (cut === title.trim()) continue
      const cutKey = normalizeSubjectKey(cut)
      const matches = longTitles.get(cutKey) ?? new Map<SubjectKey, string>()
      longTitles.set(cutKey, matches.set(key, title))
    }
  }

  for (const subject of cutSubjects) {
    // A calendar not refreshed yet still has the cut title.
    if (shownKeys.has(subject.key)) continue
    const matches = [...(longTitles.get(subject.key as SubjectKey) ?? [])]
    const [match] = matches
    if (!match || matches.length > 1) continue
    const [key, rawTitle] = match
    const target = await tx.get("subjects", key)
    const moved: Partial<SubjectRow> = { cutKey: subject.key }
    for (const field of FIELDS) {
      if (isSet(subject[field]) && !isSet(target?.[field]))
        Object.assign(moved, { [field]: subject[field] })
    }
    await tx.set("subjects", key, moved, { key, rawTitle })
    await tx.set(
      "subjects",
      subject.key,
      Object.fromEntries(
        FIELDS.filter((field) => isSet(subject[field])).map((f) => [f, null]),
      ),
    )
  }
}
