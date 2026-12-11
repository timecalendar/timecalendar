import { useStartSchoolAssistant } from "@/modules/assistant/business/useStartAssistant"
import type { AssistantStartParams } from "@/modules/assistant/types/AssistantStartParams"
import PageCircularProgress from "@/modules/shared/components/PageCircularProgress"

type SchoolAssistantStartProps = {
  schoolId: string
  fallback: AssistantStartParams["fallback"]
}

/** Loads the school, then opens its assistant. */
const SchoolAssistantStart = ({
  schoolId,
  fallback,
}: SchoolAssistantStartProps) => {
  useStartSchoolAssistant(schoolId, fallback)
  return <PageCircularProgress />
}

export default SchoolAssistantStart
