import {
  SUBJECT_NOTE_MAX_LENGTH,
  SUBJECT_TITLE_MAX_LENGTH,
} from "@timecalendar/client-core/limits"
import {
  cleanText,
  normalizeHexColor,
  normalizeSubjectKey,
} from "@timecalendar/client-core/subjects"

import type { RecordFields, subjectOverrides } from "@/db"

import { normalizeSubjectEmoji } from "./emojis"

// One student customization of a synced course, keyed by its normalized title
// (src/db/schema.ts explains why). Every styling field is optional: undefined
// means "keep what the feed says".
export interface SubjectOverride {
  normalizedKey: string
  /** One original title, shown in the manager even after the course is gone. */
  rawTitle: string
  customTitle: string | undefined
  /** `#RRGGBB`, upper-case. */
  customColor: string | undefined
  emoji: string | undefined
  note: string | undefined
  updatedAt: Date
}

/** What the student changed: a field that is named and empty was emptied. */
export interface SubjectOverrideInput {
  rawTitle: string
  customTitle?: string | undefined
  customColor?: string | undefined
  emoji?: string | undefined
  note?: string | undefined
}

/** The key is the stored one: the key of a key can be another subject. */
export type SubjectEdit = SubjectOverrideInput & { key: string }

// Only what this mapper reads: the cloud sync columns belong to `@/db`.
export type SubjectOverrideRow = Omit<
  typeof subjectOverrides.$inferSelect,
  "exam" | "hidden" | "fieldStates"
>

// Total decoding: a hand-edited or future row with a blank field, a malformed
// color or an unparseable stamp degrades to "no customization" for that field
// rather than failing the whole read.
export function rowToSubjectOverride(row: SubjectOverrideRow): SubjectOverride {
  const updatedAt = new Date(row.updatedAt)
  return {
    normalizedKey: row.normalizedKey,
    rawTitle: row.rawTitle,
    customTitle: cleanText(row.customTitle, SUBJECT_TITLE_MAX_LENGTH),
    customColor: normalizeHexColor(row.customColor),
    emoji: normalizeSubjectEmoji(row.emoji),
    note: cleanText(row.note, SUBJECT_NOTE_MAX_LENGTH),
    updatedAt: Number.isNaN(updatedAt.getTime()) ? new Date(0) : updatedAt,
  }
}

type SubjectFields = Pick<
  RecordFields["subject"],
  "color" | "emoji" | "note" | "title"
>

/**
 * What an edit saves, for the fields it names only: null when nothing is left. A
 * custom title that only restates the feed title is not a rename.
 */
export function cleanSubjectFields(
  input: SubjectOverrideInput,
): Partial<SubjectFields> {
  const title = cleanText(input.customTitle, SUBJECT_TITLE_MAX_LENGTH)
  const fields: Partial<SubjectFields> = {}
  if ("customTitle" in input)
    fields.title =
      title === undefined || title === input.rawTitle.trim() ? null : title
  if ("customColor" in input)
    fields.color = normalizeHexColor(input.customColor) ?? null
  if ("emoji" in input)
    fields.emoji = normalizeSubjectEmoji(input.emoji) ?? null
  if ("note" in input)
    fields.note = cleanText(input.note, SUBJECT_NOTE_MAX_LENGTH) ?? null
  return fields
}

/** What an edit of a subject that had nothing gives, null when it is nothing. */
export function buildSubjectOverride(
  input: SubjectOverrideInput,
  now: Date,
): SubjectOverride | null {
  const normalizedKey = normalizeSubjectKey(input.rawTitle)
  if (normalizedKey === "") return null
  const fields = cleanSubjectFields(input)
  const override: SubjectOverride = {
    normalizedKey,
    rawTitle: input.rawTitle.trim(),
    customTitle: fields.title ?? undefined,
    customColor: fields.color ?? undefined,
    emoji: fields.emoji ?? undefined,
    note: fields.note ?? undefined,
    updatedAt: now,
  }
  return hasCustomization(override) ? override : null
}

export function hasCustomization(
  override: Pick<
    SubjectOverride,
    "customTitle" | "customColor" | "emoji" | "note"
  >,
): boolean {
  return (
    override.customTitle !== undefined ||
    override.customColor !== undefined ||
    override.emoji !== undefined ||
    override.note !== undefined
  )
}
