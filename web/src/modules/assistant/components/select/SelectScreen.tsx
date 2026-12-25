import { useNavigate } from "@tanstack/react-router"
import AssistantLayoutUI from "@/modules/assistant/components/AssistantLayoutUI"
import Box from "@mui/material/Box"
import { GuideScreenChoice } from "@/modules/calendar/components/LinkRecovery/GuideScreenChoice"

/** The question before the steps, when two screens share the name of the software. */
const SelectScreen = ({ assistantName }: { assistantName: string }) => {
  const navigate = useNavigate()
  return (
    <AssistantLayoutUI>
      <Box sx={{ my: 8 }}>
        <GuideScreenChoice
          guide={assistantName}
          onChoose={(slug) =>
            void navigate({
              to: "/assistants/$assistantName",
              params: { assistantName: slug },
            })
          }
        />
      </Box>
    </AssistantLayoutUI>
  )
}

export default SelectScreen
