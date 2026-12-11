import { useNavigate, useRouter } from "@tanstack/react-router"
import { useContext } from "react"
import AssistantStep from "@/modules/assistant/components/AssistantStep"
import { AssistantContext } from "@/modules/assistant/contexts/AssistantContext"
import { findAssistant } from "@/modules/assistant/data/assistants"

const AssistantStepPage = ({
  assistantName,
  step,
}: {
  assistantName: string
  step: string
}) => {
  const { endAssistant } = useContext(AssistantContext)
  const navigate = useNavigate()
  const router = useRouter()

  const assistant = findAssistant(assistantName)
  const steps = assistant?.steps
  if (!assistant || !steps) return null

  const stepIndex = +step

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

  const onPrevious = () => {
    router.history.back()
  }

  return (
    <AssistantStep
      steps={steps}
      stepIndex={stepIndex}
      onNext={onNext}
      onPrevious={onPrevious}
    />
  )
}

export default AssistantStepPage
