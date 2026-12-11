import type { ParseKeys } from "i18next"

// The curated subject palette: twelve Material 800-tone hues, each dark enough
// to carry white label text at WCAG AA on an event surface, and spread around
// the wheel so neighbouring courses stay tellable apart. Stored verbatim as
// `#RRGGBB` (ADR 011/D3). Feature-owned data kept out of the component module.
export const SUBJECT_PALETTE = [
  "#C62828",
  "#AD1457",
  "#6A1B9A",
  "#283593",
  "#1565C0",
  "#00838F",
  "#00695C",
  "#2E7D32",
  "#558B2F",
  "#BF360C",
  "#5D4037",
  "#455A64",
] as const

export type SubjectSwatch = (typeof SUBJECT_PALETTE)[number]

export const SUBJECT_SWATCH_NAME_KEYS = {
  "#C62828": "subjects.color.red",
  "#AD1457": "subjects.color.pink",
  "#6A1B9A": "subjects.color.purple",
  "#283593": "subjects.color.indigo",
  "#1565C0": "subjects.color.blue",
  "#00838F": "subjects.color.cyan",
  "#00695C": "subjects.color.teal",
  "#2E7D32": "subjects.color.green",
  "#558B2F": "subjects.color.olive",
  "#BF360C": "subjects.color.orange",
  "#5D4037": "subjects.color.brown",
  "#455A64": "subjects.color.slate",
} as const satisfies Record<SubjectSwatch, ParseKeys>
