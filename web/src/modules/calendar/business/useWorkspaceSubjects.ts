import { useMemo, useState } from "react"
import type { SubjectKey } from "@timecalendar/client-core/subjects"
import type { WorkspaceEvent } from "../types"
import { subjectKeyOfEvent } from "./longTitles"
import type { DistinctSubject } from "./subjectOverrides"

/** Lookups over the workspace's subjects and the subject being edited. */
export function useWorkspaceSubjects(subjects: readonly DistinctSubject[]) {
  const [editingKey, setEditingKey] = useState<SubjectKey | null>(null)
  const byKey = useMemo(
    () => new Map(subjects.map((subject) => [subject.key, subject])),
    [subjects],
  )

  return {
    customizedCount: subjects.filter((subject) => subject.isCustomized).length,
    /** How many courses share `event`'s subject (at least 1). */
    occurrencesOf: (event: WorkspaceEvent | null) => {
      const key = event ? subjectKeyOfEvent(event) : ""
      return key ? (byKey.get(key)?.occurrences ?? 1) : 1
    },
    editingSubject: editingKey ? (byKey.get(editingKey) ?? null) : null,
    editSubject: (subject: DistinctSubject) => setEditingKey(subject.key),
    editSubjectOf: (event: WorkspaceEvent) => {
      const key = subjectKeyOfEvent(event)
      if (key) setEditingKey(key)
    },
    stopEditing: () => setEditingKey(null),
  }
}

export type WorkspaceSubjects = ReturnType<typeof useWorkspaceSubjects>
