import type { FieldValues, UseFormReturn } from "react-hook-form"

/**
 * What a form component hands back to its container's `onSubmit`, so the
 * container can set field-level API errors or reset the form after success.
 */
export type FormHelpers<T extends FieldValues> = Pick<
  UseFormReturn<T>,
  "setError" | "reset"
>
