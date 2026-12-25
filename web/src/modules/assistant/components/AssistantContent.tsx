import {
  needsScreenChoice,
  SELECT_ASSISTANT_NAME,
} from "@/modules/assistant/business/assistantCatalog"
import AssistantNotFoundUI from "@/modules/assistant/components/AssistantNotFoundUI"
import SelectAssistant from "@/modules/assistant/components/select/SelectAssistant"
import SelectScreen from "@/modules/assistant/components/select/SelectScreen"

/**
 * An assistant without steps. Step-by-step assistants never land here: their
 * route redirects to the first step.
 */
const AssistantContent = ({ assistantName }: { assistantName: string }) => {
  if (assistantName === SELECT_ASSISTANT_NAME) return <SelectAssistant />
  return needsScreenChoice(assistantName) ? (
    <SelectScreen assistantName={assistantName} />
  ) : (
    <AssistantNotFoundUI />
  )
}

export default AssistantContent
