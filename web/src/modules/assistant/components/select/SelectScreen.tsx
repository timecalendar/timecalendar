import { useCanGoBack, useNavigate, useRouter } from "@tanstack/react-router"
import { useTranslation } from "react-i18next"
import { SELECT_ASSISTANT_NAME } from "@/modules/assistant/business/assistantCatalog"
import AssistantLayoutUI from "@/modules/assistant/components/AssistantLayoutUI"
import Box from "@mui/material/Box"
import Button from "@mui/material/Button"
import { GuideScreenChoice } from "@/modules/calendar/components/LinkRecovery/GuideScreenChoice"

/** The question before the steps, when two screens share the name of the software. */
const SelectScreen = ({ assistantName }: { assistantName: string }) => {
  const { t } = useTranslation("assistant")
  const navigate = useNavigate()
  const router = useRouter()
  const canGoBack = useCanGoBack()
  const open = (name: string) =>
    void navigate({
      to: "/assistants/$assistantName",
      params: { assistantName: name },
    })
  return (
    <AssistantLayoutUI>
      <Box sx={{ my: 8 }}>
        <GuideScreenChoice guide={assistantName} onChoose={open} />
        {/* The app shows this page without the buttons of a browser, and opens
            it first for a school: the list of software comes before it. */}
        <Button
          variant="text"
          onClick={() =>
            canGoBack ? router.history.back() : open(SELECT_ASSISTANT_NAME)
          }
          sx={{ mt: 5 }}
        >
          {t("select.back")}
        </Button>
      </Box>
    </AssistantLayoutUI>
  )
}

export default SelectScreen
