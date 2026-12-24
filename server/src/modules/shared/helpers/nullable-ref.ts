import type { Type } from "@nestjs/common"
import { getSchemaPath, type ApiPropertyOptions } from "@nestjs/swagger"

/**
 * The type of a property that has `nullableRef`. Written `T | null`, the plugin
 * of Nest would add a `nullable` without a type, which says nothing.
 */
export type OrNull<T> = T | null

/**
 * An object or null. In OpenAPI 3.0, `nullable` only counts beside a `type`,
 * and a reference refuses null whatever stands beside it. An `enum` must hold
 * null itself.
 */
export const nullableRef = (model: Type) =>
  ({
    // Named, or the plugin adds an `allOf`. Nest leaves it out of the document.
    type: "object",
    anyOf: [
      { $ref: getSchemaPath(model) },
      { type: "object", nullable: true, enum: [null] },
    ],
  }) as ApiPropertyOptions
