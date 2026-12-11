import type { SubjectEntry } from "@/features/subject-customization/data"

// Shared SubjectEntry builders for the ui tests (not a test file itself).
export function subjectEntry(
  partial: Partial<SubjectEntry> = {},
): SubjectEntry {
  return {
    key: "mat101",
    rawTitle: "MAT101",
    feedColor: "#1E88E5",
    occurrences: 4,
    override: undefined,
    title: "MAT101",
    color: "#1E88E5",
    emoji: undefined,
    note: undefined,
    customized: false,
    ...partial,
  }
}

export function customizedEntry(): SubjectEntry {
  const override = {
    normalizedKey: "inf3042_gr2_td_s1",
    rawTitle: "INF3042_GR2_TD_S1",
    customTitle: "Algorithmique",
    customColor: "#1565C0",
    emoji: "💻",
    note: "Bât. Nautibus, apporter PC",
    updatedAt: new Date("2026-12-11T08:00:00.000Z"),
  }
  return subjectEntry({
    key: override.normalizedKey,
    rawTitle: override.rawTitle,
    feedColor: "#E53935",
    occurrences: 12,
    override,
    title: "Algorithmique",
    color: "#1565C0",
    emoji: "💻",
    note: override.note,
    customized: true,
  })
}
