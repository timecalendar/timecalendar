import { useNavigate } from "@tanstack/react-router"
import { useContext, useEffect } from "react"
import { AssistantContext } from "@/modules/assistant/contexts/AssistantContext"
import type { AssistantStartParams } from "@/modules/assistant/types/AssistantStartParams"
import PageCircularProgress from "@/modules/shared/components/PageCircularProgress"
import useLoading from "@/modules/shared/hooks/useLoading"

/** Resolves the school's assistant from the app's query string, then opens it. */
const AssistantStartPage = ({ params }: { params: AssistantStartParams }) => {
  const navigate = useNavigate()
  const { initAssistant } = useContext(AssistantContext)

  const [loading, init] = useLoading(async () => {
    const assistantName = await initAssistant(params)
    await navigate({
      to: "/assistants/$assistantName",
      params: { assistantName },
      replace: true,
    })
  })

  // Runs once when the WebView opens the assistant.
  useEffect(() => {
    void init()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  return loading ? <PageCircularProgress /> : null
}

export default AssistantStartPage
