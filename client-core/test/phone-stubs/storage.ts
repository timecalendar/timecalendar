export const STORAGE_KEYS = { examOverrides: "examOverrides" }
export const isStringArray = (value: unknown): value is string[] =>
  Array.isArray(value) && value.every((item) => typeof item === "string")
