import { guideVariants } from "@timecalendar/client-core/import-recovery"
import adeAssistant from "@/modules/assistant/business/assistants/ade"
import adeShareAssistant from "@/modules/assistant/business/assistants/adeShare"
import celcatAssistant from "@/modules/assistant/business/assistants/celcat"
import celcatMailAssistant from "@/modules/assistant/business/assistants/celcatMail"
import genericAssistant from "@/modules/assistant/business/assistants/generic"
import hplanningAssistant from "@/modules/assistant/business/assistants/hplanning"
import type { AssistantStepContent } from "@/modules/assistant/types/StepContent"

/** The assistant without steps: the picker of timetable software. */
export const SELECT_ASSISTANT_NAME = "select"

export const stepAssistants: AssistantStepContent[] = [
  adeAssistant,
  adeShareAssistant,
  { ...adeAssistant, name: "ade-export" },
  celcatAssistant,
  celcatMailAssistant,
  { ...celcatAssistant, name: "celcat-list" },
  genericAssistant,
  hplanningAssistant,
]

/** The step-by-step assistant with this name, if there is one. */
export const findStepAssistant = (assistantName: string) =>
  stepAssistants.find((assistant) => assistant.name === assistantName)

/** True for a name that two screens share: the student says which one is theirs. */
export const needsScreenChoice = (assistantName: string) => {
  const variants = guideVariants(assistantName)
  return (
    variants.length > 0 && variants.every(({ slug }) => slug !== assistantName)
  )
}
