import { useNavigate, useRouter } from "@tanstack/react-router"
import { useTranslation } from "react-i18next"
import AssistantLayoutUI from "@/modules/assistant/components/AssistantLayoutUI"
import Box from "@mui/material/Box"
import Button from "@mui/material/Button"
import { GuideScreenChoice } from "@/modules/calendar/components/LinkRecovery/GuideScreenChoice"

/** The question before the steps, when two screens share the name of the software. */
const SelectScreen = ({ assistantName }: { assistantName: string }) => {
  const { t } = useTranslation("assistant")
  const navigate = useNavigate()
  const router = useRouter()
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
        {/* The app shows this page without the buttons of a browser. */}
        <Button
          variant="text"
          onClick={() => router.history.back()}
          sx={{ mt: 5 }}
        >
          {t("select.back")}
        </Button>
      </Box>
    </AssistantLayoutUI>
  )
}

export default SelectScreen
