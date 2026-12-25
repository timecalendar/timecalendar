import ChevronRightRounded from "@mui/icons-material/ChevronRightRounded"
import Box from "@mui/material/Box"
import Button from "@mui/material/Button"
import { useState } from "react"
import { useTranslation } from "react-i18next"
import { GuideScreenChoice } from "@/modules/calendar/components/LinkRecovery/GuideScreenChoice"
import {
  type ImportGuideConfig,
  stepsOf,
} from "@/modules/guides/business/importGuides"
import { GuideStepsListUI } from "@/modules/guides/components/GuideStepsListUI"

/** The steps of one software, after the screen of the student when two share its name. */
export function ImportGuide({ guide }: { guide: ImportGuideConfig }) {
  const { t } = useTranslation("assistant")
  const [screen, setScreen] = useState<string | null>(null)
  const steps = stepsOf(guide, screen)
  if (!steps)
    return (
      <Box sx={{ maxWidth: 720 }}>
        <GuideScreenChoice guide={guide.id} onChoose={setScreen} />
      </Box>
    )
  return (
    <>
      {screen && (
        <Button
          variant="text"
          onClick={() => setScreen(null)}
          endIcon={<ChevronRightRounded />}
          sx={{ px: 0, mb: 6 }}
        >
          {t("guides.otherScreen")}
        </Button>
      )}
      <GuideStepsListUI
        steps={steps}
        lightPlate={guide.lightPlate}
        darkPlate={guide.darkPlate}
      />
    </>
  )
}
