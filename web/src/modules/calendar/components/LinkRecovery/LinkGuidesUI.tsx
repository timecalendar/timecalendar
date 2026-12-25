import ChevronRightRounded from "@mui/icons-material/ChevronRightRounded"
import Button from "@mui/material/Button"
import Stack from "@mui/material/Stack"
import {
  GUIDE_SCREENS,
  LINK_GUIDES,
  type LinkGuide,
} from "@timecalendar/client-core/import-recovery"
import { GuideChooserUI } from "./GuideChooserUI"
import { LinkGuideUI } from "./LinkGuideUI"
import type { ReactNode } from "react"
import { useRecoveryTexts } from "./useRecoveryTexts"

/** The steps for the student's site, or the question that finds which one it is. */
export function LinkGuidesUI({
  guides,
  openPage,
  onChange,
}: {
  /** One: its steps. Several: the screens to choose from. */
  guides: readonly LinkGuide[]
  /** The button to the page of the school, when we know it. */
  openPage?: ReactNode
  onChange: (guides: readonly LinkGuide[]) => void
}) {
  const texts = useRecoveryTexts()
  const [guide, another] = guides
  if (!guide || another)
    return (
      <>
        {openPage}
        <GuideChooserUI
          choices={guides.map((name) => ({
            name,
            words: texts.guides[name].screen,
            screen: GUIDE_SCREENS[name].screen,
          }))}
          onChoose={(next) => onChange([next])}
        />
      </>
    )
  return (
    <Stack spacing={4}>
      <LinkGuideUI guide={guide} openPage={openPage} />
      <Button
        variant="text"
        onClick={() => onChange(LINK_GUIDES)}
        endIcon={<ChevronRightRounded />}
        // The words start where those above do.
        sx={{ alignSelf: "flex-start", px: 0 }}
      >
        {texts.chooser.change}
      </Button>
    </Stack>
  )
}
