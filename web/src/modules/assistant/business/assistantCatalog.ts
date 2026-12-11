import adeAssistant from "@/modules/assistant/business/assistants/ade"
import celcatAssistant from "@/modules/assistant/business/assistants/celcat"
import genericAssistant from "@/modules/assistant/business/assistants/generic"
import hplanningAssistant from "@/modules/assistant/business/assistants/hplanning"
import type { AssistantStepContent } from "@/modules/assistant/types/StepContent"

/** The assistant without steps: the picker of timetable software. */
export const SELECT_ASSISTANT_NAME = "select"

export const stepAssistants: AssistantStepContent[] = [
  adeAssistant,
  celcatAssistant,
  genericAssistant,
  hplanningAssistant,
]

/** The step-by-step assistant with this name, if there is one. */
export const findStepAssistant = (assistantName: string) =>
  stepAssistants.find((assistant) => assistant.name === assistantName)
