import { useStartManualAssistant } from "@/modules/assistant/business/useStartAssistant"
import type { AssistantStartParams } from "@/modules/assistant/types/AssistantStartParams"
import PageCircularProgress from "@/components/PageCircularProgress"

/** Opens the assistant the app chose for a school the student typed. */
const ManualAssistantStart = ({
  params,
}: {
  params: Omit<AssistantStartParams, "schoolId" | "fallback">
}) => {
  useStartManualAssistant(params)
  return <PageCircularProgress />
}

export default ManualAssistantStart
