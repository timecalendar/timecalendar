import type { OpenAPIObject } from "@nestjs/swagger"
import Ajv from "ajv"

/** OpenAPI 3.0 says `nullable: true` where JSON Schema says "or null". */
const toJsonSchema = (value: unknown): unknown => {
  if (Array.isArray(value)) return value.map(toJsonSchema)
  if (typeof value !== "object" || value === null) return value
  const { nullable, ...rest } = value as Record<string, unknown>
  const schema = Object.fromEntries(
    Object.entries(rest).map(([key, child]) => [key, toJsonSchema(child)]),
  )
  return nullable === true ? { anyOf: [schema, { type: "null" }] } : schema
}

/** Says why a message is not the named schema of the document. Empty: it is. */
export const createSchemaChecker = (document: OpenAPIObject) => {
  const ajv = new Ajv({
    strict: false,
    allErrors: true,
    validateFormats: false,
  }).addSchema(toJsonSchema(document) as object, "openapi")

  return (name: string, message: unknown): string[] => {
    const validate = ajv.getSchema(`openapi#/components/schemas/${name}`)
    if (!validate) throw new Error(`The document has no schema ${name}`)
    return validate(message)
      ? []
      : (validate.errors ?? []).map(
          ({ instancePath, message: reason }) => `${instancePath} ${reason}`,
        )
  }
}
