import type { ExamOverrides } from "../business/examDetection"
import {
  buildSubjectRule,
  normalizeSubjectKey,
  type SubjectExamRule,
  type SubjectRuleInput,
} from "../business/subjectOverrides"
import type { SubjectRulesSnapshot, WorkspaceState } from "../types"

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
