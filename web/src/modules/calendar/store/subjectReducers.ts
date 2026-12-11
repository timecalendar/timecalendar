import {
  type ExamOverrides,
  type ExamResolution,
  getSubjectExamRule,
} from "../business/examDetection"
import {
  buildSubjectRule,
  normalizeSubjectKey,
  type SubjectExamRule,
  type SubjectRuleInput,
} from "../business/subjectOverrides"
import type {
  SubjectRulesSnapshot,
  WorkspaceEvent,
  WorkspaceState,
} from "../types"

// Pure reducers for the local subject rules and the tri-state exam overrides.

const addUnique = (list: readonly string[], value: string) =>
  list.includes(value) ? [...list] : [...list, value]

const removeItem = (list: readonly string[], value: string) =>
  list.filter((item) => item !== value)

const copyExamOverrides = (overrides: ExamOverrides): ExamOverrides => ({
  forcedUids: [...overrides.forcedUids],
  dismissedUids: [...overrides.dismissedUids],
  forcedSubjects: [...overrides.forcedSubjects],
  dismissedSubjects: [...overrides.dismissedSubjects],
})

type ExamRuleChange = "forced" | "dismissed" | "auto"

const forcedList = (
  list: readonly string[],
  value: string,
  rule: ExamRuleChange,
) => (rule === "forced" ? addUnique(list, value) : removeItem(list, value))

const dismissedList = (
  list: readonly string[],
  value: string,
  rule: ExamRuleChange,
) => (rule === "dismissed" ? addUnique(list, value) : removeItem(list, value))

function setUidRule(
  state: WorkspaceState,
  uid: string,
  rule: ExamRuleChange,
): WorkspaceState {
  const clean = uid.trim()
  if (!clean) return state
  const { examOverrides } = state
  return {
    ...state,
    examOverrides: {
      ...examOverrides,
      forcedUids: forcedList(examOverrides.forcedUids, clean, rule),
      dismissedUids: dismissedList(examOverrides.dismissedUids, clean, rule),
    },
  }
}

function setSubjectRule(
  state: WorkspaceState,
  rawTitleOrKey: string,
  rule: ExamRuleChange,
  uidToClear?: string,
): WorkspaceState {
  const key = normalizeSubjectKey(rawTitleOrKey)
  if (!key) return state
  const base = uidToClear ? setUidRule(state, uidToClear, "auto") : state
  const { examOverrides } = base
  return {
    ...base,
    examOverrides: {
      ...examOverrides,
      forcedSubjects: forcedList(examOverrides.forcedSubjects, key, rule),
      dismissedSubjects: dismissedList(
        examOverrides.dismissedSubjects,
        key,
        rule,
      ),
    },
  }
}

export const markExamByUid = (state: WorkspaceState, uid: string) =>
  setUidRule(state, uid, "forced")

export const dismissExamByUid = (state: WorkspaceState, uid: string) =>
  setUidRule(state, uid, "dismissed")

export const clearExamByUid = (state: WorkspaceState, uid: string) =>
  setUidRule(state, uid, "auto")

export const markExamBySubject = (
  state: WorkspaceState,
  rawTitleOrKey: string,
  uidToClear?: string,
) => setSubjectRule(state, rawTitleOrKey, "forced", uidToClear)

export const dismissExamBySubject = (
  state: WorkspaceState,
  rawTitleOrKey: string,
  uidToClear?: string,
) => setSubjectRule(state, rawTitleOrKey, "dismissed", uidToClear)

export const clearExamBySubject = (
  state: WorkspaceState,
  rawTitleOrKey: string,
  uidToClear?: string,
) => setSubjectRule(state, rawTitleOrKey, "auto", uidToClear)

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
  const rawTitle = event.originalTitle ?? event.title
  if (scope === "subject" && normalizeSubjectKey(rawTitle)) {
    // An explicit rule: sibling sessions may not share this one's detection.
    return setSubjectRule(
      state,
      rawTitle,
      isExam ? "forced" : "dismissed",
      event.uid,
    )
  }
  const cleared = clearExamByUid(state, event.uid)
  const fallback = getSubjectExamRule(cleared.examOverrides, rawTitle)
  const fallsBackTo =
    fallback === "auto"
      ? (event.examResolution?.autoDetected ?? false)
      : fallback === "forced"
  if (fallsBackTo === isExam) return cleared
  return setUidRule(state, event.uid, isExam ? "forced" : "dismissed")
}

export const restoreExamOverrides = (
  state: WorkspaceState,
  snapshot: ExamOverrides,
): WorkspaceState => ({ ...state, examOverrides: copyExamOverrides(snapshot) })

export function saveSubjectRule(
  state: WorkspaceState,
  input: SubjectRuleInput & { examRule?: SubjectExamRule },
): WorkspaceState {
  const key = normalizeSubjectKey(input.rawTitle)
  if (!key) return state
  const rule = buildSubjectRule(input)
  const subjects = { ...state.subjects }
  if (rule) subjects[key] = rule
  else delete subjects[key]
  const next: WorkspaceState = { ...state, subjects }
  return input.examRule ? setSubjectRule(next, key, input.examRule) : next
}

export function resetSubjectRule(
  state: WorkspaceState,
  rawTitleOrKey: string,
): WorkspaceState {
  const key = normalizeSubjectKey(rawTitleOrKey)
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
