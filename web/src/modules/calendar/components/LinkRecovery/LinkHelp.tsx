import ExpandMoreRounded from "@mui/icons-material/ExpandMoreRounded"
import Accordion from "@mui/material/Accordion"
import AccordionDetails from "@mui/material/AccordionDetails"
import AccordionSummary from "@mui/material/AccordionSummary"
import Typography from "@mui/material/Typography"
import {
  guidesOfSchool,
  type LinkGuide,
} from "@timecalendar/client-core/import-recovery"
import { useState } from "react"
import { LinkGuidesUI } from "./LinkGuidesUI"
import { useRecoveryTexts } from "./useRecoveryTexts"

/** Where the link is, before the first paste. Open when we know the school's site. */
export function LinkHelp({ assistant }: { assistant?: string }) {
  const texts = useRecoveryTexts()
  const known = guidesOfSchool(assistant)
  const [guides, setGuides] = useState<readonly LinkGuide[]>(known.guides)
  return (
    <Accordion defaultExpanded={known.isKnown}>
      <AccordionSummary expandIcon={<ExpandMoreRounded />}>
        <Typography component="span" sx={{ fontWeight: 600 }}>
          {texts.where}
        </Typography>
      </AccordionSummary>
      <AccordionDetails>
        <LinkGuidesUI guides={guides} onChange={setGuides} />
      </AccordionDetails>
    </Accordion>
  )
}
