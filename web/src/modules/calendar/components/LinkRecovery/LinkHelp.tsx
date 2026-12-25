import ExpandMoreRounded from "@mui/icons-material/ExpandMoreRounded"
import Accordion from "@mui/material/Accordion"
import AccordionDetails from "@mui/material/AccordionDetails"
import AccordionSummary from "@mui/material/AccordionSummary"
import Typography from "@mui/material/Typography"
import type { LinkGuide } from "@timecalendar/client-core/import-recovery"
import { LinkGuidesUI } from "./LinkGuidesUI"
import { useRecoveryTexts } from "./useRecoveryTexts"

/** Where the link is, before the first paste. */
export function LinkHelp({
  guides,
  onChange,
  isOpenAtFirst,
}: {
  guides: readonly LinkGuide[]
  onChange: (guides: readonly LinkGuide[]) => void
  isOpenAtFirst: boolean
}) {
  const texts = useRecoveryTexts()
  return (
    <Accordion defaultExpanded={isOpenAtFirst}>
      <AccordionSummary expandIcon={<ExpandMoreRounded />}>
        <Typography component="span" sx={{ fontWeight: 600 }}>
          {texts.where}
        </Typography>
      </AccordionSummary>
      <AccordionDetails>
        <LinkGuidesUI guides={guides} onChange={onChange} />
      </AccordionDetails>
    </Accordion>
  )
}
