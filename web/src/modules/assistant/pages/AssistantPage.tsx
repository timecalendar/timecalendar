import { SuspenseErrorBoundary } from "@/components/SuspenseErrorBoundary"
import AssistantContent from "@/modules/assistant/components/AssistantContent"

/** An assistant without steps (the software picker). */
const AssistantPage = ({ assistantName }: { assistantName: string }) => (
  <SuspenseErrorBoundary resetKeys={[assistantName]}>
    <AssistantContent assistantName={assistantName} />
  </SuspenseErrorBoundary>
)

export default AssistantPage
