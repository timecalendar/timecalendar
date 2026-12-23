import {
  type ExamOverridesSet,
  type ExamResolution,
  getSubjectExamOverride,
  type SubjectExamOverride,
  withClearedExamSubject,
  withClearedExamUid,
  withDismissedExamSubject,
  withDismissedExamUid,
  withForcedExamSubject,
  withForcedExamUid,
} from "@timecalendar/client-core/exams"
import type { SubjectKey } from "@timecalendar/client-core/subjects"
import { feedTitleOf, subjectKeyIn } from "../business/subjectIdentity"
import {
  buildSubjectRule,
  type SubjectRuleInput,
} from "../business/subjectOverrides"
import type {
  SubjectRulesSnapshot,
  WorkspaceEvent,
  WorkspaceState,
} from "../types"

// Pure reducers for the local subject rules and the tri-state exam overrides.

const copyExamOverrides = (overrides: ExamOverridesSet): ExamOverridesSet => ({
  forcedUids: [...overrides.forcedUids],
  dismissedUids: [...overrides.dismissedUids],
  forcedSubjects: [...overrides.forcedSubjects],
  dismissedSubjects: [...overrides.dismissedSubjects],
})

const withExamOverrides = (
  state: WorkspaceState,
  examOverrides: ExamOverridesSet,
): WorkspaceState =>
  examOverrides === state.examOverrides ? state : { ...state, examOverrides }

export const markExamByUid = (state: WorkspaceState, uid: string) =>
  withExamOverrides(state, withForcedExamUid(state.examOverrides, uid))

export const dismissExamByUid = (state: WorkspaceState, uid: string) =>
  withExamOverrides(state, withDismissedExamUid(state.examOverrides, uid))

export const clearExamByUid = (state: WorkspaceState, uid: string) =>
  withExamOverrides(state, withClearedExamUid(state.examOverrides, uid))

const SUBJECT_EXAM_CHANGES = {
  forced: withForcedExamSubject,
  dismissed: withDismissedExamSubject,
  auto: withClearedExamSubject,
} as const satisfies Record<SubjectExamOverride, unknown>

const setSubjectExamRule = (
  state: WorkspaceState,
  key: SubjectKey,
  rule: SubjectExamOverride,
  uidToClear?: string,
) =>
  withExamOverrides(
    state,
    SUBJECT_EXAM_CHANGES[rule](state.examOverrides, key, uidToClear),
  )

export const markExamBySubject = (
  state: WorkspaceState,
  key: SubjectKey,
  uidToClear?: string,
) => setSubjectExamRule(state, key, "forced", uidToClear)

export const dismissExamBySubject = (
  state: WorkspaceState,
  key: SubjectKey,
  uidToClear?: string,
) => setSubjectExamRule(state, key, "dismissed", uidToClear)

export const clearExamBySubject = (
  state: WorkspaceState,
  key: SubjectKey,
  uidToClear?: string,
) => setSubjectExamRule(state, key, "auto", uidToClear)

/** Which sessions an exam action applies to. */
export type ExamScope = "occurrence" | "subject"

/**
 * Makes `event` an exam (or not) for one session or its whole subject. For a
 * single session, the override is dropped instead when the subject rule or
 * automatic detection already gives the wanted status.
 */
export function setEventExamStatus(
  state: WorkspaceState,
  event: Pick<WorkspaceEvent, "uid" | "title" | "originalTitle"> & {
    examResolution?: Pick<ExamResolution, "autoDetected">
  },
  isExam: boolean,
  scope: ExamScope,
): WorkspaceState {
  const key = subjectKeyIn(state, feedTitleOf(event))
  if (scope === "subject" && key) {
    // An explicit rule: sibling sessions may not share this one's detection.
    return setSubjectExamRule(
      state,
      key,
      isExam ? "forced" : "dismissed",
      event.uid,
    )
  }
  const cleared = clearExamByUid(state, event.uid)
  const fallback = getSubjectExamOverride(cleared.examOverrides, key)
  const fallsBackTo =
    fallback === "auto"
      ? (event.examResolution?.autoDetected ?? false)
      : fallback === "forced"
  if (fallsBackTo === isExam) return cleared
  return isExam
    ? markExamByUid(state, event.uid)
    : dismissExamByUid(state, event.uid)
}

export const restoreExamOverrides = (
  state: WorkspaceState,
  snapshot: ExamOverridesSet,
): WorkspaceState => ({ ...state, examOverrides: copyExamOverrides(snapshot) })

export type SaveSubjectInput = SubjectRuleInput & {
  /** The key the subject already has; computed from `rawTitle` without one. */
  key?: SubjectKey
  examRule?: SubjectExamOverride
}

export function saveSubjectRule(
  state: WorkspaceState,
  input: SaveSubjectInput,
): WorkspaceState {
  const key = input.key ?? subjectKeyIn(state, input.rawTitle)
  if (!key) return state
  const rule = buildSubjectRule(input)
  const subjects = { ...state.subjects }
  if (rule) subjects[key] = rule
  else delete subjects[key]
  const next: WorkspaceState = { ...state, subjects }
  return input.examRule ? setSubjectExamRule(next, key, input.examRule) : next
}

export function resetSubjectRule(
  state: WorkspaceState,
  key: SubjectKey,
): WorkspaceState {
  if (!key) return state
  const subjects = { ...state.subjects }
  delete subjects[key]
  return clearExamBySubject({ ...state, subjects }, key)
}

export const resetAllSubjectRules = (
  state: WorkspaceState,
): WorkspaceState => ({
  ...state,
  subjects: {},
  examOverrides: {
    ...state.examOverrides,
    forcedSubjects: [],
    dismissedSubjects: [],
  },
})

export const restoreSubjectRulesSnapshot = (
  state: WorkspaceState,
  snapshot: SubjectRulesSnapshot,
): WorkspaceState => ({
  ...state,
  subjects: { ...snapshot.subjects },
  examOverrides: copyExamOverrides(snapshot.examOverrides),
})
