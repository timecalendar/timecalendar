import { ValueTransformer } from "typeorm"

/**
 * Postgres returns a bigint as text. Only for values that stay far below 2^53,
 * such as counters. A raw query still returns text.
 */
export const bigintNumber: ValueTransformer = {
  to: (value: unknown) => value,
  from: (value: string | null) => (value === null ? null : Number(value)),
}
