/** The school an assistant session starts from, as the assistant needs it. */
export type AssistantSchool = {
  id: string
  name: string
  /** The guide that walks the student through the import, or the assistant of that name. */
  assistantSlug: string
  /** The slug of the assistant to open when the app asks for the fallback. */
  fallbackAssistantSlug: string | undefined
}
