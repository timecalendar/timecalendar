/** What the assistant remembers between steps to create the calendar at the end. */
export type AssistantSession = {
  /** The school the app opened the assistant for, if any. */
  school?: { id: string; name: string }
  /** The school the student typed in the app, when it is not a known school. */
  schoolName?: string
  /** The student's grade, used as the calendar name. */
  gradeName?: string
}
