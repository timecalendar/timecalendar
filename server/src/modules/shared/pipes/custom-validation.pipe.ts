import { ValidationPipe, ArgumentMetadata, Injectable } from "@nestjs/common"
import type { ValidatorOptions } from "class-validator"

export const REWRITE_VALIDATION_OPTIONS = "REWRITE_VALIDATION_OPTIONS"
export const SKIP_DEEP_TRANSFORM = "SKIP_DEEP_TRANSFORM"

const isPlainObject = (value: unknown): value is Record<string, unknown> => {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return false
  }
  const proto: unknown = Object.getPrototypeOf(value)
  return proto === Object.prototype || proto === null
}

@Injectable()
export class CustomValidationPipe extends ValidationPipe {
  async transform(
    value: unknown,
    metadata: ArgumentMetadata,
  ): Promise<unknown> {
    const metatype = metadata.metatype
    if (
      metatype &&
      Reflect.getMetadata(SKIP_DEEP_TRANSFORM, metatype) === true &&
      isPlainObject(value)
    ) {
      return this.transformShallow(
        value,
        metatype as new () => Record<string, unknown>,
      )
    }

    const options = metatype
      ? (Reflect.getMetadata(REWRITE_VALIDATION_OPTIONS, metatype) as
          | ValidatorOptions
          | undefined)
      : undefined
    let originOptions: ValidatorOptions | undefined
    if (options) {
      originOptions = { ...this.validatorOptions }
      this.validatorOptions = Object.assign(this.validatorOptions, options)
    }
    // Not awaited on purpose: ValidationPipe reads `validatorOptions`
    // synchronously when it starts validating, so the shared pipe instance is
    // restored before another request can observe the rewritten options.
    const result = super.transform(value, metadata) as Promise<unknown>
    if (originOptions) {
      this.validatorOptions = originOptions
    }
    return result
  }

  /**
   * Shallow DTO instantiation + `class-validator` pass for DTOs whose custom
   * validator handles deep tree validation, prototype/key checks, and sparse
   * array checks directly (avoiding O(N) deep-cloning inside class-transformer
   * and NestJS ValidationPipe pre-passes).
   */
  private async transformShallow(
    value: Record<string, unknown>,
    metatype: new () => Record<string, unknown>,
  ): Promise<unknown> {
    const entity = new metatype()
    for (const key of Object.keys(value)) {
      if (key === "__proto__" || key === "constructor" || key === "prototype") {
        continue
      }
      entity[key] = value[key]
    }
    const errors = await this.validate(entity, {
      ...this.validatorOptions,
      validationError: {
        target: false,
        ...this.validatorOptions?.validationError,
      },
    })
    if (errors.length > 0) {
      throw await this.exceptionFactory(errors)
    }
    return this.isTransformEnabled ? entity : value
  }
}
