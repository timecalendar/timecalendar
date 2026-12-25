import { createFileRoute, useLocation } from "@tanstack/react-router"
import { useState } from "react"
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
  // Read once: opening the assistant changes the location while this page still
  // shows, and without a school it would open the generic assistant instead.
  const [params] = useState(() => parseAssistantSearchString(searchStr))
  return <AssistantStartPage params={params} />
}
