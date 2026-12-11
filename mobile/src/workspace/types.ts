export type WorkspaceSection =
  | "home"
  | "calendar"
  | "tasks"
  | "activity"
  | "subjects"
  | "settings"

export type CompanionKind =
  | "none"
  | "inspector"
  | "tasks"
  | "activity"
  | "search"

export type PersonalEventPrefill = {
  readonly title?: string | undefined
  readonly dayKey?: string | undefined
}
