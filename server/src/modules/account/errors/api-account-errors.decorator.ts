import { applyDecorators, UseFilters } from "@nestjs/common"
import { ApiExtraModels, ApiResponse, getSchemaPath } from "@nestjs/swagger"
import {
  ACCOUNT_ERRORS,
  AccountError,
  AccountErrorCode,
} from "modules/account/errors/account-error.model"
import { AccountExceptionFilter } from "modules/account/errors/account-exception.filter"

const RETRY_AFTER = {
  "Retry-After": {
    description: "Seconds to wait.",
    schema: { type: "integer" as const },
  },
}

/** Answers errors in our shape, and writes each code in the OpenAPI document. */
export const ApiAccountErrors = (...codes: AccountErrorCode[]) => {
  const statuses = [
    ...new Set(codes.map((code) => ACCOUNT_ERRORS[code].status)),
  ]
  return applyDecorators(
    UseFilters(AccountExceptionFilter),
    ApiExtraModels(AccountError),
    ...statuses.map((status) => {
      const possible = codes.filter(
        (code) => ACCOUNT_ERRORS[code].status === status,
      )
      return ApiResponse({
        status,
        description: possible.map((code) => `\`${code}\``).join(", "),
        ...(status === 429 ? { headers: RETRY_AFTER } : {}),
        content: {
          "application/json": {
            schema: { $ref: getSchemaPath(AccountError) },
            examples: Object.fromEntries(
              possible.map((code) => [
                code,
                {
                  value: {
                    statusCode: status,
                    code,
                    message: ACCOUNT_ERRORS[code].message,
                  },
                },
              ]),
            ),
          },
        },
      })
    }),
  )
}
