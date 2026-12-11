import Button from "@mui/material/Button"
import Stack from "@mui/material/Stack"
import Typography from "@mui/material/Typography"
import { useTranslation } from "react-i18next"
import adeImage from "@/modules/assistant/assets/images/select/ade.png"
import celcatImage from "@/modules/assistant/assets/images/select/celcat.png"
import hplanningImage from "@/modules/assistant/assets/images/select/hplanning.png"
import AssistantLayoutUI from "@/modules/assistant/components/AssistantLayoutUI"
import AssistantCardUI from "@/modules/assistant/components/select/AssistantCardUI"

type SelectAssistantUIProps = {
  onBack: () => void
  onAddIcalUrl: () => void
}

/** The software picker: one card per supported timetable software. */
const SelectAssistantUI = ({
  onBack,
  onAddIcalUrl,
}: SelectAssistantUIProps) => {
  const { t } = useTranslation("assistant")
  return (
    <AssistantLayoutUI>
      <Stack spacing={5} sx={{ my: 8 }}>
        <Typography variant="h2" component="h1">
          {t("select.title")}
        </Typography>
        <Typography sx={{ color: "text.secondary" }}>
          {t("select.description")}
        </Typography>
        <Stack spacing={3}>
          <AssistantCardUI title="ADE" name="ade" image={adeImage} />
          <AssistantCardUI
            title="Hyperplanning"
            name="hplanning"
            image={hplanningImage}
          />
          <AssistantCardUI title="Celcat" name="celcat" image={celcatImage} />
          <AssistantCardUI title={t("select.other")} name="generic" />
        </Stack>
        <Stack
          direction="row"
          spacing={2}
          sx={{ justifyContent: "space-between" }}
        >
          <Button variant="text" onClick={onBack}>
            {t("select.back")}
          </Button>
          <Button variant="outlined" onClick={onAddIcalUrl}>
            {t("select.addIcalUrl")}
          </Button>
        </Stack>
      </Stack>
    </AssistantLayoutUI>
  )
}

export default SelectAssistantUI
