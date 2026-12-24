import { defineConfig } from "orval"

const isOnlyNull = (schema: unknown): boolean =>
  typeof schema === "object" &&
  schema !== null &&
  "enum" in schema &&
  Array.isArray(schema.enum) &&
  schema.enum.length === 1 &&
  schema.enum[0] === null

/**
 * The document says "this object or null" as OpenAPI 3.0 asks: `anyOf` with a
 * schema that holds only null. Orval writes that schema as nothing at all
 * (`Account |  | null`), so it reads the short form here.
 */
const shortenNulls = <T>(value: T): T => {
  if (Array.isArray(value)) return value.map(shortenNulls) as T
  if (typeof value !== "object" || value === null) return value
  const schema = Object.fromEntries(
    Object.entries(value).map(([key, child]) => [key, shortenNulls(child)]),
  )
  if (!Array.isArray(schema.anyOf) || !schema.anyOf.some(isOnlyNull)) {
    return schema as T
  }
  return {
    ...schema,
    nullable: true,
    anyOf: schema.anyOf.filter((branch) => !isOnlyNull(branch)),
  } as T
}

export default defineConfig({
  timecalendar: {
    input: {
      target: "../openapi/openapi.json",
      override: { transformer: shortenNulls },
    },
    output: {
      target: "src/api/generated",
      mode: "tags-split",
      client: "react-query",
      httpClient: "fetch",
      override: {
        mutator: {
          path: "src/api/mutator.ts",
          name: "customFetch",
        },
        operations: {
          ExportGuideV1Controller_findCatalogue: {
            mutator: {
              path: "src/api/mutator.ts",
              name: "customFetchResponse",
            },
            fetch: {
              includeHttpResponseReturnType: true,
            },
          },
        },
        fetch: {
          includeHttpResponseReturnType: false,
        },
      },
    },
    hooks: {
      afterAllFilesWrite: "oxfmt",
    },
  },
})
