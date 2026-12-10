import { ValidationPipe, ArgumentMetadata, Injectable } from "@nestjs/common"
import type { ValidatorOptions } from "class-validator"

export const REWRITE_VALIDATION_OPTIONS = "REWRITE_VALIDATION_OPTIONS"

@Injectable()
export class CustomValidationPipe extends ValidationPipe {
  transform(value: unknown, metadata: ArgumentMetadata): Promise<unknown> {
    const options = metadata.metatype
      ? (Reflect.getMetadata(REWRITE_VALIDATION_OPTIONS, metadata.metatype) as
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
}
