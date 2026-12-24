import type { OpenAPIObject } from "@nestjs/swagger"
import Ajv from "ajv"

/**
 * Says why a message is not the named schema of the document. Empty: it is.
 *
 * Ajv reads `nullable` as OpenAPI 3.0 does: null needs a `type` beside it, and
 * its place in an `enum`. It throws on a `nullable` without a type.
 */
export const createSchemaChecker = (document: OpenAPIObject) => {
  const ajv = new Ajv({
    strict: false,
    allErrors: true,
    validateFormats: false,
  }).addSchema(document, "openapi")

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
