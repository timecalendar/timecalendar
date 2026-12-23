import type {
  ExamResolution,
  SubjectExamOverride,
} from "@timecalendar/client-core/exams"
import {
  SUBJECT_NOTE_MAX_LENGTH,
  SUBJECT_TITLE_MAX_LENGTH,
} from "@timecalendar/client-core/limits"
import {
  cleanText,
  normalizeHexColor,
  normalizeSubjectKey,
  type SubjectKey,
} from "@timecalendar/client-core/subjects"
import { ellipsize } from "./cutText"

// Local-first subject customization (zero backend): saved under the subject's
// key (subjectIdentity.ts) so custom names, OKLCH-resolved colors, emojis and notes survive
// every ADE / Celcat / Hyperplanning sync.

export type SubjectRule = {
  /** One original feed title, shown even when the course is no longer in cache. */
  rawTitle: string
  customTitle?: string
  /** Opaque `#RRGGBB` hex, upper-case. */
  customColor?: string
  emoji?: string
  note?: string
}

export type SubjectRuleInput = {
  rawTitle: string
  customTitle?: string
  customColor?: string
  emoji?: string
  note?: string
}

/** Curated 12-hue palette (matches mobile's subject palette, OKLCH-resolved). */
// Each colour and emoji is named by its `calendar:subjects.colors.<name>` or
// `calendar:subjects.emojis.<name>` key.
export const SUBJECT_PALETTE = [
  { hex: "#C62828", name: "red" },
  { hex: "#AD1457", name: "pink" },
  { hex: "#6A1B9A", name: "purple" },
  { hex: "#283593", name: "indigo" },
  { hex: "#1565C0", name: "blue" },
  { hex: "#00838F", name: "cyan" },
  { hex: "#00695C", name: "teal" },
  { hex: "#2E7D32", name: "green" },
  { hex: "#558B2F", name: "olive" },
  { hex: "#BF360C", name: "orange" },
  { hex: "#5D4037", name: "brown" },
  { hex: "#455A64", name: "slate" },
] as const

export const SUBJECT_EMOJIS = [
  { emoji: "📚", name: "course" },
  { emoji: "💻", name: "computing" },
  { emoji: "🧪", name: "lab" },
  { emoji: "📐", name: "maths" },
  { emoji: "⚖️", name: "law" },
  { emoji: "🧠", name: "cognitive" },
  { emoji: "📊", name: "statistics" },
  { emoji: "🌍", name: "languages" },
  { emoji: "🎨", name: "design" },
  { emoji: "⚙️", name: "engineering" },
  { emoji: "🏥", name: "medicine" },
  { emoji: "📝", name: "writing" },
] as const

export function normalizeSubjectEmoji(
  value: string | null | undefined,
): string | undefined {
  if (typeof value !== "string") return undefined
  const trimmed = value.trim()
  if (!trimmed) return undefined
  return Array.from(trimmed).slice(0, 8).join("")
}

/** Builds a clean `SubjectRule` or `null` if nothing is customized. */
export function buildSubjectRule(input: SubjectRuleInput): SubjectRule | null {
  const key = normalizeSubjectKey(input.rawTitle)
  if (!key) return null
  const rawTitle = input.rawTitle.trim()
  const customTitle = cleanText(input.customTitle, SUBJECT_TITLE_MAX_LENGTH)
  const customColor = normalizeHexColor(input.customColor)
  const emoji = normalizeSubjectEmoji(input.emoji)
  const note = cleanText(input.note, SUBJECT_NOTE_MAX_LENGTH)
  const rule: SubjectRule = {
    rawTitle,
    ...(customTitle && customTitle !== rawTitle ? { customTitle } : {}),
    ...(customColor ? { customColor } : {}),
    ...(emoji ? { emoji } : {}),
    ...(note ? { note } : {}),
  }
  const hasCustomization =
    rule.customTitle !== undefined ||
    rule.customColor !== undefined ||
    rule.emoji !== undefined ||
    rule.note !== undefined
  return hasCustomization ? rule : null
}

const FEED_TITLE_DISPLAY_LENGTH = 300

/** A feed title as it is shown: cut when very long. */
export const displayFeedTitle = (rawTitle: string) =>
  ellipsize(rawTitle, FEED_TITLE_DISPLAY_LENGTH)

/** Composes the display title (optional emoji prefix + custom or feed title). */
export function formatSubjectDisplayTitle(
  rawTitle: string,
  rule?: SubjectRule,
): string {
  const base = rule?.customTitle ?? displayFeedTitle(rawTitle)
  return rule?.emoji ? `${rule.emoji} ${base}` : base
}

export type DistinctSubject = {
  key: SubjectKey
  rawTitle: string
  displayTitle: string
  feedColor: string
  effectiveColor: string
  occurrences: number
  rule?: SubjectRule
  examRule: SubjectExamOverride
  isCustomized: boolean
}

export type ExamOverrideFields = {
  /** Raw feed title when renamed or prefixed with an emoji. */
  originalTitle?: string
  /** Persistent note attached to the course's subject. */
  subjectNote?: string
  /** True when any subject customization (title, color, emoji, note) applies. */
  isCustomized?: boolean
  /** Tri-state exam resolution for badges, attribution, and dismiss scopes. */
  examResolution?: ExamResolution
}
