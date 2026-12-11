import type { Href } from "expo-router"

// The editor sheet's href. The normalized key travels as a query param (expo-
// router encodes it), so a title holding `/`, `?` or `#` round-trips intact.
export function subjectEditorRoute(normalizedKey: string): Href {
  return { pathname: "/subject-editor", params: { key: normalizedKey } }
}

/** A route param that may arrive repeated — the first value wins. */
export function firstParam(
  value: string | string[] | undefined,
): string | undefined {
  return Array.isArray(value) ? value[0] : value
}
