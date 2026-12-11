import type { ParseKeys } from "i18next"

// The quick emoji set, one per common family of university course. It is ALSO
// the validation set: an override only ever stores one of these exact strings,
// so a stored emoji can never be a half-cut ZWJ sequence or arbitrary text.
export const SUBJECT_EMOJIS = [
  { emoji: "📚", nameKey: "subjects.emoji.books" },
  { emoji: "💻", nameKey: "subjects.emoji.computer" },
  { emoji: "🧪", nameKey: "subjects.emoji.lab" },
  { emoji: "📐", nameKey: "subjects.emoji.maths" },
  { emoji: "⚖️", nameKey: "subjects.emoji.law" },
  { emoji: "🎨", nameKey: "subjects.emoji.arts" },
  { emoji: "🌍", nameKey: "subjects.emoji.geography" },
  { emoji: "📝", nameKey: "subjects.emoji.writing" },
  { emoji: "🔬", nameKey: "subjects.emoji.science" },
  { emoji: "💼", nameKey: "subjects.emoji.business" },
  { emoji: "🗣️", nameKey: "subjects.emoji.languages" },
  { emoji: "🏛️", nameKey: "subjects.emoji.history" },
] as const satisfies readonly { emoji: string; nameKey: ParseKeys }[]

const ALLOWED = new Set<string>(SUBJECT_EMOJIS.map((item) => item.emoji))

/**
 * The emoji exactly as the set spells it, or undefined. Accepts the bare form
 * of a VS16 emoji ("⚖" for "⚖️"), which some keyboards and stores drop.
 */
export function normalizeSubjectEmoji(
  value: string | null | undefined,
): string | undefined {
  const trimmed = value?.trim() ?? ""
  if (trimmed === "") return undefined
  if (ALLOWED.has(trimmed)) return trimmed
  const withSelector = `${trimmed.replace(/️/gu, "")}️`
  return ALLOWED.has(withSelector) ? withSelector : undefined
}
