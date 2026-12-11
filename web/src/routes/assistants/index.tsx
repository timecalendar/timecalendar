import { createFileRoute } from "@tanstack/react-router"
import { parseAssistantStartParams } from "@/modules/assistant/types/AssistantStartParams"
import AssistantStartPage from "@/modules/assistant/pages/AssistantStartPage"

export const Route = createFileRoute("/assistants/")({
  validateSearch: parseAssistantStartParams,
  component: Page,
})

function Page() {
  const params = Route.useSearch()
  return <AssistantStartPage params={params} />
}
