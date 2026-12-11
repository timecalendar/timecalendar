import Typography from "@mui/material/Typography"
import type { AssistantStepContent } from "@/modules/assistant/types/StepContent"

/** An assistant without steps (the software picker) renders itself. */
const AssistantPage = ({
  assistant,
}: {
  assistant: AssistantStepContent | undefined
}) => {
  if (!assistant)
    return (
      <Typography role="alert" sx={{ p: 6 }}>
        Assistant not found
      </Typography>
    )
  if (assistant.render) return <>{assistant.render()}</>
  return null
}

export default AssistantPage
