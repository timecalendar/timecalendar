import { createFileRoute } from "@tanstack/react-router"
import AssistantStepPage from "@/modules/assistant/pages/AssistantStepPage"

export const Route = createFileRoute("/assistants/$assistantName/steps/$step")({
  component: Page,
})

function Page() {
  const { assistantName, step } = Route.useParams()
  return <AssistantStepPage assistantName={assistantName} step={step} />
}
