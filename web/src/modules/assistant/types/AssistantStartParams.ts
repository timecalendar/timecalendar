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
    // Numeric and boolean values (e.g. `fallback=true`) arrive JSON-parsed from the router.
    else if (typeof value === "number" || typeof value === "boolean")
      params[key] = String(value)
  }
  return params
}

/** Parses the raw URL query string without JSON coercion (preserves e.g. `gradeName=1.10`, `fallback=true`). */
export const parseAssistantSearchString = (
  searchStr: string,
): AssistantStartParams => {
  const raw = new URLSearchParams(searchStr)
  const params: AssistantStartParams = {}
  for (const key of KEYS) {
    const value = raw.get(key)
    if (value) params[key] = value
  }
  return params
}
