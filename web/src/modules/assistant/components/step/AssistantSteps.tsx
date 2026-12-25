import { useNavigate, useRouter } from "@tanstack/react-router"
import { sharedGuideName } from "@timecalendar/client-core/import-recovery"
import { findStepAssistant } from "@/modules/assistant/business/assistantCatalog"
import { useEndAssistant } from "@/modules/assistant/business/useEndAssistant"
import AssistantStepUI from "@/modules/assistant/components/step/AssistantStepUI"

type AssistantStepsProps = {
  assistantName: string
  step: string
}

/** One step of a step-by-step assistant; the last "Suivant" ends the assistant. */
const AssistantSteps = ({ assistantName, step }: AssistantStepsProps) => {
  const navigate = useNavigate()
  const router = useRouter()
  const endAssistant = useEndAssistant()

  const assistant = findStepAssistant(assistantName)
  if (!assistant) return null

  const { steps } = assistant
  const stepIndex = +step

  const sharedName = sharedGuideName(assistant.name)

  const onNext = () => {
    if (stepIndex === steps.length - 1) {
      endAssistant()
    } else {
      void navigate({
        to: "/assistants/$assistantName/steps/$step",
        params: { assistantName: assistant.name, step: String(stepIndex + 1) },
      })
    }
  }

  return (
    <AssistantStepUI
      steps={steps}
      stepIndex={stepIndex}
      onNext={onNext}
      onPrevious={() => router.history.back()}
      onOtherScreen={
        sharedName === null
          ? undefined
          : () =>
              void navigate({
                to: "/assistants/$assistantName",
                params: { assistantName: sharedName },
              })
      }
    />
  )
}

export default AssistantSteps
