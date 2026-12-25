import { createFileRoute, redirect } from "@tanstack/react-router"
import {
  findStepAssistant,
  needsScreenChoice,
} from "@/modules/assistant/business/assistantCatalog"
import AssistantPage from "@/modules/assistant/pages/AssistantPage"

export const Route = createFileRoute("/assistants/$assistantName/")({
  // A step-by-step assistant opens on its first step.
  beforeLoad: ({ params: { assistantName } }) => {
    if (findStepAssistant(assistantName) && !needsScreenChoice(assistantName))
      throw redirect({
        to: "/assistants/$assistantName/steps/$step",
        params: { assistantName, step: "0" },
        replace: true,
      })
  },
  component: Page,
})

function Page() {
  const { assistantName } = Route.useParams()
  return <AssistantPage assistantName={assistantName} />
}
