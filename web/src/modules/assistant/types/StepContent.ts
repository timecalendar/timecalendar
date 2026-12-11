import type { ParseKeys } from "i18next"

/** A key of the `assistant` namespace. */
export type AssistantKey = ParseKeys<"assistant">

/** A step-by-step assistant for one timetable software. */
export type AssistantStepContent = {
  name: string
  steps: StepContent[]
}

/** A step's copy, as `assistant` keys; descriptions and legends may hold `<p>` and `<strong>`. */
export type StepContent = {
  title: AssistantKey
  description: AssistantKey
  /** An image URL (a Vite asset import). */
  image?: string
  legend?: AssistantKey
}
