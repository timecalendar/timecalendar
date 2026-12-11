import { createFileRoute, useLocation } from "@tanstack/react-router"
import {
  parseAssistantSearchString,
  parseAssistantStartParams,
} from "@/modules/assistant/types/AssistantStartParams"
import AssistantStartPage from "@/modules/assistant/pages/AssistantStartPage"

export const Route = createFileRoute("/assistants/")({
  validateSearch: parseAssistantStartParams,
  component: Page,
})

function Page() {
  const searchStr = useLocation({ select: (location) => location.searchStr })
  const params = parseAssistantSearchString(searchStr)
  return <AssistantStartPage params={params} />
}
