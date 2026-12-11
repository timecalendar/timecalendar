import { SELECT_ASSISTANT_NAME } from "@/modules/assistant/business/assistantCatalog"
import AssistantNotFoundUI from "@/modules/assistant/components/AssistantNotFoundUI"
import SelectAssistant from "@/modules/assistant/components/select/SelectAssistant"

/**
 * An assistant without steps. Step-by-step assistants never land here: their
 * route redirects to the first step.
 */
const AssistantContent = ({ assistantName }: { assistantName: string }) =>
  assistantName === SELECT_ASSISTANT_NAME ? (
    <SelectAssistant />
  ) : (
    <AssistantNotFoundUI />
  )

export default AssistantContent
