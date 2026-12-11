import type { ReactNode } from "react"

/** A step-by-step assistant for one timetable software. */
export type AssistantStepContent = {
  name: string
  steps: StepContent[]
}

export type StepContent = {
  title: ReactNode
  description: ReactNode
  /** An image URL (a Vite asset import). */
  image?: string
  legend?: ReactNode
}
