import type { ReactNode } from "react"

export type AssistantStepContent = {
  name: string
  steps?: StepContent[]
  render?: () => ReactNode
}

export type StepContent = {
  title: ReactNode
  description: ReactNode
  /** An image URL (a Vite asset import). */
  image?: string
  legend?: ReactNode
}
