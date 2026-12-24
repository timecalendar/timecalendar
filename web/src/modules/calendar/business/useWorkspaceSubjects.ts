import { useMemo, useState } from "react"
import type { WorkspaceEvent } from "../types"
import { subjectKeyOfEvent } from "./longTitles"
import type { DistinctSubject } from "./subjectOverrides"

/** Lookups over the workspace's subjects and the subject being edited. */
export function useWorkspaceSubjects(subjects: readonly DistinctSubject[]) {
  const [opened, setOpened] = useState<DistinctSubject | null>(null)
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
    /**
     * The one that was opened when a refresh took it away: the form must not
     * close on what the student is typing.
     */
    editingSubject: opened && (byKey.get(opened.key) ?? opened),
    editSubject: setOpened,
    editSubjectOf: (event: WorkspaceEvent) =>
      setOpened(byKey.get(subjectKeyOfEvent(event)) ?? null),
    stopEditing: () => setOpened(null),
  }
}

export type WorkspaceSubjects = ReturnType<typeof useWorkspaceSubjects>
