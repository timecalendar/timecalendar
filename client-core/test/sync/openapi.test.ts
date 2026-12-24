import { readFileSync } from "node:fs"
import { Ajv } from "ajv"
import { describe, expect, it } from "vitest"
import type {
  AnyRecord,
  SyncAnswer,
  SyncRequest,
} from "../../src/sync/contract"
import { EXAMPLES } from "./examples"

// The server writes openapi.json from its code: these examples hold on both sides.

type Json = Record<string, unknown>
type Content = { content?: { "application/json"?: { schema?: object } } }
type Route = { requestBody?: Content; responses: Record<string, Content> }

const document = JSON.parse(
  readFileSync(
    new URL("../../../openapi/openapi.json", import.meta.url),
    "utf8",
  ),
) as { paths: Record<string, Record<string, Route>> }

/**
 * OpenAPI 3.0 says `nullable` where JSON Schema says "or null". With `isClosed`,
 * a name that the document does not have is an error.
 */
const toJsonSchema = (value: unknown, isClosed: boolean): unknown => {
  if (Array.isArray(value))
    return value.map((item) => toJsonSchema(item, isClosed))
  if (typeof value !== "object" || value === null) return value
  const { nullable, ...rest } = value as Json
  const schema = Object.fromEntries(
    Object.entries(rest).map(([key, child]) => [
      key,
      toJsonSchema(child, isClosed),
    ]),
  )
  if (isClosed && schema["type"] === "object" && schema["properties"])
    schema["additionalProperties"] = false
  return nullable === true ? { anyOf: [schema, { type: "null" }] } : schema
}

const createChecker = (isClosed: boolean) => {
  const ajv = new Ajv({
    strict: false,
    allErrors: true,
    validateFormats: false,
  }).addSchema(toJsonSchema(document, isClosed) as Json, "openapi")
  return (pointer: string, message: unknown): string[] => {
    const validate = ajv.getSchema(`openapi#${pointer}`)
    if (!validate) throw new Error(`Not in the document: ${pointer}`)
    if (validate(message)) return []
    return (validate.errors ?? []).map(
      (error) => `${error.instancePath} ${error.message}`,
    )
  }
}
const check = createChecker(true)
const checkNewer = createChecker(false)

const escape = (path: string) => encodeURIComponent(path.replaceAll("/", "~1"))
const JSON_BODY = "/content/application~1json/schema"

const syncMessages = EXAMPLES.flatMap((example) =>
  example.route === "POST /v1/sync" && example.is !== "answer"
    ? [
        {
          name: example.name,
          request: example.request as SyncRequest,
          answer: example.answer as SyncAnswer,
          isNewer: example.newer === true,
        },
      ]
    : [],
)

describe("openapi/openapi.json", () => {
  it.each(EXAMPLES)("accepts $route $status: $name", (example) => {
    const [method = "", path = ""] = example.route.split(" ")
    const route = document.paths[path]?.[method.toLowerCase()]
    expect(route, example.route).toBeDefined()
    const pointer = `/paths/${escape(path)}/${method.toLowerCase()}`
    const isAccepted = "newer" in example ? checkNewer : check

    if ("request" in example)
      expect(
        isAccepted(`${pointer}/requestBody${JSON_BODY}`, example.request),
      ).toEqual([])
    expect(
      isAccepted(
        `${pointer}/responses/${example.status}${JSON_BODY}`,
        example.answer,
      ),
    ).toEqual([])
  })

  // The messages leave the values open, for a newer app. `SyncFieldsByKind` has
  // their form.
  it.each(syncMessages.filter(({ isNewer }) => !isNewer))(
    "has the fields of each kind: $name",
    ({ request, answer }) => {
      const refused = new Set(
        answer.results
          .filter((result) => "refused" in result)
          .map(({ id }) => id),
      )
      const fields = [
        ...request.changes
          .filter(({ id }) => !refused.has(id))
          .map((change) => ({
            kind: change.kind,
            fields: "set" in change ? change.set : undefined,
          })),
        ...answer.records.map((record: AnyRecord) => ({
          kind: record.kind,
          fields: "fields" in record ? record.fields : record.discarded,
        })),
      ].filter((item) => item.fields !== undefined)
      for (const item of fields)
        expect(
          check("/components/schemas/SyncFieldsByKind", {
            [item.kind]: item.fields,
          }),
          item.kind,
        ).toEqual([])
    },
  )
})
