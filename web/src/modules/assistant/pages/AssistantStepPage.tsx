import { SuspenseErrorBoundary } from "@/components/SuspenseErrorBoundary"
import AssistantSteps from "@/modules/assistant/components/step/AssistantSteps"

const AssistantStepPage = ({
  assistantName,
  step,
}: {
  assistantName: string
  step: string
}) => (
  <SuspenseErrorBoundary resetKeys={[assistantName, step]}>
    <AssistantSteps assistantName={assistantName} step={step} />
  </SuspenseErrorBoundary>
)

export default AssistantStepPage
