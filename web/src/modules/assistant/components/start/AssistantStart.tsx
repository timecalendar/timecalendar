import ManualAssistantStart from "@/modules/assistant/components/start/ManualAssistantStart"
import SchoolAssistantStart from "@/modules/assistant/components/start/SchoolAssistantStart"
import type { AssistantStartParams } from "@/modules/assistant/types/AssistantStartParams"

/** Resolves the assistant from the app's query string, then opens it. */
const AssistantStart = ({
  params: { schoolId, fallback, ...params },
}: {
  params: AssistantStartParams
}) =>
  schoolId ? (
    <SchoolAssistantStart schoolId={schoolId} fallback={fallback} />
  ) : (
    <ManualAssistantStart params={params} />
  )

export default AssistantStart
