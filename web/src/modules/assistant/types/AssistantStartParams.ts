/** The query string the mobile app opens `/assistants` with. */
export type AssistantStartParams = {
  schoolId?: string
  fallback?: string
  schoolName?: string
  gradeName?: string
  assistant?: string
}

const KEYS = [
  "schoolId",
  "fallback",
  "schoolName",
  "gradeName",
  "assistant",
] as const

/** Keeps the known, non-empty string parameters (the `|| undefined` of the original page). */
export const parseAssistantStartParams = (
  search: Record<string, unknown>,
): AssistantStartParams => {
  const params: AssistantStartParams = {}
  for (const key of KEYS) {
    const value = search[key]
    if (typeof value === "string" && value !== "") params[key] = value
    // Numeric-looking values arrive parsed as numbers from the router.
    else if (typeof value === "number") params[key] = String(value)
  }
  return params
}
