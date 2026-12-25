import OpenInNewRounded from "@mui/icons-material/OpenInNewRounded"
import Stack from "@mui/material/Stack"
import Typography from "@mui/material/Typography"
import {
  GUIDE_SCREENS,
  type ImportRecovery,
  isSecret,
  type LinkGuide,
  shortenPasted,
} from "@timecalendar/client-core/import-recovery"
import { useState } from "react"
import { AppButton } from "@timecalendar/design/components"
import { LinkComparisonUI } from "./LinkComparisonUI"
import { LinkGuidesUI } from "./LinkGuidesUI"
import { PastedLinkUI } from "./PastedLinkUI"
import { useRecoveryTexts } from "./useRecoveryTexts"

/** The link cannot work: what it is, and the steps to the right one. */
export function NewLinkStep({
  recovery,
  pasted,
  pasteReady,
  onPasteReady,
}: {
  recovery: ImportRecovery
  pasted: string
  /** The student knows where to go: the next gesture is the paste. */
  pasteReady: boolean
  onPasteReady: () => void
}) {
  const texts = useRecoveryTexts()
  const [guides, setGuides] = useState<readonly LinkGuide[]>(recovery.guides)
  const guide = guides.length === 1 ? guides[0] : undefined
  const shown = shortenPasted(pasted)
  // Both screens of ADE give the same link.
  const [linkHolds = null, another] = new Set(
    guides.map((name) => GUIDE_SCREENS[name].linkHolds),
  )
  const openPage = recovery.linkPage && (
    <AppButton
      href={recovery.linkPage}
      target="_blank"
      rel="noopener noreferrer"
      variant={pasteReady ? "outlined" : "contained"}
      endIcon={<OpenInNewRounded />}
      onClick={onPasteReady}
    >
      {texts.openPage}
    </AppButton>
  )
  return (
    <Stack spacing={6}>
      {recovery.isAnotherThing ? (
        <LinkComparisonUI
          pasted={shown}
          linkHolds={another === undefined ? linkHolds : null}
        />
      ) : (
        !isSecret(recovery.reason) && <PastedLinkUI link={shown} />
      )}
      <Stack spacing={4}>
        {guide && (
          <Typography variant="title" component="h3">
            {texts.where}
          </Typography>
        )}
        <LinkGuidesUI
          guides={guides}
          openPage={openPage}
          onChange={(next) => {
            setGuides(next)
            if (next.length === 1 && !recovery.linkPage) onPasteReady()
          }}
        />
      </Stack>
    </Stack>
  )
}
