import { readFileSync } from "node:fs"
import { Ajv } from "ajv"
import { describe, expect, it } from "vitest"
import {
  type AnyRecord,
  getPerson,
  type SyncAnswer,
  type SyncRequest,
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

/** A name that the document does not have becomes an error. */
const close = (value: unknown): unknown => {
  if (Array.isArray(value)) return value.map(close)
  if (typeof value !== "object" || value === null) return value
  const schema: Json = Object.fromEntries(
    Object.entries(value).map(([key, child]) => [key, close(child)]),
  )
  return schema["type"] === "object" && schema["properties"]
    ? { ...schema, additionalProperties: false }
    : schema
}

/**
 * Ajv reads `nullable` as OpenAPI 3.0 does: null needs a `type` beside it, and
 * its place in an `enum`. It throws on a `nullable` without a type.
 */
const createChecker = (isClosed: boolean) => {
  const ajv = new Ajv({
    strict: false,
    allErrors: true,
    validateFormats: false,
  }).addSchema((isClosed ? close(document) : document) as Json, "openapi")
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

const findNullables = (value: unknown, path: string): [string, Json][] => {
  if (typeof value !== "object" || value === null) return []
  const schema = value as Json
  return [
    ...(schema["nullable"] === true ? [[path, schema] as [string, Json]] : []),
    ...Object.entries(schema).flatMap(([key, child]) =>
      findNullables(child, `${path}/${key}`),
    ),
  ]
}

describe("openapi/openapi.json", () => {
  it("accepts null wherever it says nullable", () => {
    const nullables = findNullables(document, "")
    expect(nullables.length).toBeGreaterThan(0)
    const refusing = nullables.filter(
      ([, schema]) =>
        typeof schema["type"] !== "string" ||
        (Array.isArray(schema["enum"]) && !schema["enum"].includes(null)),
    )
    expect(refusing.map(([path]) => path)).toEqual([])
  })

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

  it("accepts a calendar without a school, but not without a name", () => {
    const calendar = {
      id: "c1",
      token: "token",
      name: "Cours",
      schoolName: null,
      lastUpdatedAt: "2026-10-04T08:00:00Z",
      createdAt: "2026-10-01T08:00:00Z",
    }
    const isCalendar = (value: unknown) =>
      check("/components/schemas/CalendarOnServer", value)

    expect(isCalendar(calendar)).toEqual([])
    expect(isCalendar({ ...calendar, schoolId: null })).toEqual([])
    expect(isCalendar({ ...calendar, name: null })).not.toEqual([])
  })

  it("keeps null out of the school that installed apps read", () => {
    const calendar = {
      id: "c1",
      token: "token",
      name: "Cours",
      schoolName: null,
      lastUpdatedAt: "2026-10-04T08:00:00Z",
      createdAt: "2026-10-01T08:00:00Z",
    }
    const isCalendar = (value: unknown) =>
      check("/components/schemas/CalendarForPublic", value)

    expect(isCalendar(calendar)).toEqual([])
    expect(isCalendar({ ...calendar, schoolId: null })).not.toEqual([])
  })

  it("accepts the person that `getPerson` names, and no other form", () => {
    const person = getPerson("https://login.example.test/realm", "abc")
    const isStart = (body: unknown) =>
      check("/components/schemas/StartAccountRequest", body)
    const isState = (body: unknown) =>
      check("/components/schemas/AccountState", body)

    expect(isStart({ person })).toEqual([])
    expect(isState({ status: "none", account: null, person })).toEqual([])
    for (const wrong of [person.toUpperCase(), person.slice(1), null])
      expect(isStart({ person: wrong })).not.toEqual([])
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
