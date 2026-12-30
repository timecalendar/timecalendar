import { ApiProperty } from "@nestjs/swagger"
import { Type } from "class-transformer"
import {
  IsString,
  ValidateNested,
  ValidatorConstraint,
  ValidatorConstraintInterface,
} from "class-validator"

export class SchoolGroupItem {
  @ApiProperty({ type: String })
  @IsString()
  text: string

  @ApiProperty({ type: String })
  @IsString()
  value: string

  @ApiProperty({ type: () => SchoolGroupItem, isArray: true })
  @Type(() => SchoolGroupItem)
  @ValidateNested()
  children: SchoolGroupItem[]
}

/**
 * Iterative validator for SchoolGroupItem trees.
 *
 * Replaces `@Type(() => SchoolGroupItem)` + `@ValidateNested()` on large ADE
 * group trees (3k-11k+ nodes), avoiding per-node class-transformer instantiation
 * and reflection overhead while preserving exact shape and
 * `forbidNonWhitelisted` parity.
 */
@ValidatorConstraint({ name: "isSchoolGroupTree", async: false })
export class IsSchoolGroupTree implements ValidatorConstraintInterface {
  validate(value: unknown): boolean {
    if (!Array.isArray(value)) return false

    const stack: unknown[] = []
    for (let i = value.length - 1; i >= 0; i--) {
      if (!(i in value)) return false
      stack.push(value[i])
    }

    while (stack.length > 0) {
      const node = stack.pop()
      if (typeof node !== "object" || node === null || Array.isArray(node)) {
        return false
      }
      const proto: unknown = Object.getPrototypeOf(node)
      if (proto !== Object.prototype && proto !== null) {
        return false
      }

      const record = node as Record<string, unknown>
      for (const key in record) {
        if (key !== "text" && key !== "value" && key !== "children") {
          return false
        }
      }

      if (typeof record.text !== "string" || typeof record.value !== "string") {
        return false
      }

      const { children } = record
      if (children !== undefined) {
        if (!Array.isArray(children)) return false
        for (let i = children.length - 1; i >= 0; i--) {
          if (!(i in children)) return false
          stack.push(children[i])
        }
      }
    }

    return true
  }

  defaultMessage(): string {
    return "groups must be an array of valid school group items"
  }
}
