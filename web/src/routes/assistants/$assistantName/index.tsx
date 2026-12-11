import { createFileRoute, redirect } from "@tanstack/react-router"
import { findAssistant } from "@/modules/assistant/data/assistants"
import AssistantPage from "@/modules/assistant/pages/AssistantPage"

export const Route = createFileRoute("/assistants/$assistantName/")({
  // A step-by-step assistant opens on its first step.
  beforeLoad: ({ params: { assistantName } }) => {
    if (findAssistant(assistantName)?.steps)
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
  return <AssistantPage assistant={findAssistant(assistantName)} />
}
