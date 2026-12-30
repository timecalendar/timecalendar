import { ApiProperty } from "@nestjs/swagger"
import { Type } from "class-transformer"
import {
  IsString,
  ValidateNested,
  ValidatorConstraint,
  ValidatorConstraintInterface,
} from "class-validator"

export const MAX_SCHOOL_GROUP_TREE_DEPTH = 64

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
 * `forbidNonWhitelisted` parity, with explicit max-depth and cycle guards.
 */
@ValidatorConstraint({ name: "isSchoolGroupTree", async: false })
export class IsSchoolGroupTree implements ValidatorConstraintInterface {
  validate(value: unknown): boolean {
    if (!Array.isArray(value)) return false

    const visited = new Set<object>([value])
    const nodeStack: unknown[] = []
    const depthStack: number[] = []
    for (let i = value.length - 1; i >= 0; i--) {
      if (!(i in value)) return false
      nodeStack.push(value[i])
      depthStack.push(1)
    }

    while (nodeStack.length > 0) {
      const node = nodeStack.pop()
      const depth = depthStack.pop()!
      if (depth > MAX_SCHOOL_GROUP_TREE_DEPTH) {
        return false
      }
      if (typeof node !== "object" || node === null || Array.isArray(node)) {
        return false
      }
      if (visited.has(node)) {
        return false
      }
      visited.add(node)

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
        if (visited.has(children)) return false
        visited.add(children)
        const nextDepth = depth + 1
        if (children.length > 0 && nextDepth > MAX_SCHOOL_GROUP_TREE_DEPTH) {
          return false
        }
        for (let i = children.length - 1; i >= 0; i--) {
          if (!(i in children)) return false
          nodeStack.push(children[i])
          depthStack.push(nextDepth)
        }
      }
    }

    return true
  }

  defaultMessage(): string {
    return "groups must be an array of valid school group items"
  }
}
