import Typography from "@mui/material/Typography"
import { useTranslation } from "react-i18next"

const AssistantNotFoundUI = () => {
  const { t } = useTranslation("assistant")
  return (
    <Typography role="alert" sx={{ p: 6 }}>
      {t("notFound")}
    </Typography>
  )
}

export default AssistantNotFoundUI
