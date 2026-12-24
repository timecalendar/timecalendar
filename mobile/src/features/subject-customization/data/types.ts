import { dateToIso, type subjectOverrides } from "@/db"

import { normalizeSubjectEmoji } from "./emojis"
import { normalizeSubjectKey } from "./normalize"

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

/** What the editor submits — the key is derived, the stamp is the writer's. */
export interface SubjectOverrideInput {
  rawTitle: string
  customTitle?: string | undefined
  customColor?: string | undefined
  emoji?: string | undefined
  note?: string | undefined
}

// Only what this mapper reads: the cloud sync columns belong to `@/db`.
export type SubjectOverrideRow = Omit<
  typeof subjectOverrides.$inferSelect,
  "exam" | "hidden" | "fieldStates"
>

export const SUBJECT_TITLE_MAX_LENGTH = 80
export const SUBJECT_NOTE_MAX_LENGTH = 500

const HEX_COLOR = /^#?([0-9a-f]{6})$/iu

/** `#RRGGBB` (upper-case) for a valid 6-digit hex, otherwise undefined. */
export function normalizeHexColor(
  value: string | null | undefined,
): string | undefined {
  const match =
    value === null || value === undefined ? null : HEX_COLOR.exec(value.trim())
  return match?.[1] === undefined ? undefined : `#${match[1].toUpperCase()}`
}

// Code points that only extend the one before them: the zero-width joiner of
// an emoji sequence ("👨‍💻"), the emoji presentation selector (VS16), the skin
// tone modifiers and the combining accents. Ranges by code point — no `\p{…}`
// property escape (Hermes; the tools/eslint-rules source contract).
const ZWJ = 0x200d

function extendsPrevious(code: number | undefined): boolean {
  if (code === undefined) return false
  return (
    code === ZWJ ||
    code === 0xfe0f ||
    (code >= 0x1f3fb && code <= 0x1f3ff) ||
    (code >= 0x0300 && code <= 0x036f)
  )
}

// Cut at a code-point boundary, never inside a surrogate pair, and backed off
// to the start of a joined sequence: a cap landing inside "👨‍💻" or "⚖️" drops
// the whole emoji rather than leaving "👨" plus a dangling joiner.
function cleanText(
  value: string | null | undefined,
  maxLength: number,
): string | undefined {
  const trimmed = value?.trim() ?? ""
  if (trimmed === "") return undefined
  const codePoints = Array.from(trimmed)
  if (codePoints.length <= maxLength) return trimmed
  let end = maxLength
  while (
    end > 0 &&
    (extendsPrevious(codePoints[end]?.codePointAt(0)) ||
      codePoints[end - 1]?.codePointAt(0) === ZWJ)
  ) {
    end -= 1
  }
  const cut = codePoints.slice(0, end).join("").trimEnd()
  return cut === "" ? undefined : cut
}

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

export function subjectOverrideToRow(
  override: SubjectOverride,
): SubjectOverrideRow {
  return {
    normalizedKey: override.normalizedKey,
    rawTitle: override.rawTitle,
    customTitle: override.customTitle ?? null,
    customColor: override.customColor ?? null,
    emoji: override.emoji ?? null,
    note: override.note ?? null,
    updatedAt: dateToIso(override.updatedAt),
  }
}

/**
 * Normalize an editor submission into the override to persist, or `null` when
 * nothing is left to customize (the caller deletes instead of writing an empty
 * row). A custom title that only restates the feed title is not a rename.
 */
export function buildSubjectOverride(
  input: SubjectOverrideInput,
  now: Date,
): SubjectOverride | null {
  const normalizedKey = normalizeSubjectKey(input.rawTitle)
  if (normalizedKey === "") return null
  const rawTitle = input.rawTitle.trim()
  const customTitle = cleanText(input.customTitle, SUBJECT_TITLE_MAX_LENGTH)
  const override: SubjectOverride = {
    normalizedKey,
    rawTitle,
    customTitle: customTitle === rawTitle ? undefined : customTitle,
    customColor: normalizeHexColor(input.customColor),
    emoji: normalizeSubjectEmoji(input.emoji),
    note: cleanText(input.note, SUBJECT_NOTE_MAX_LENGTH),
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
