import CloudQueueRounded from "@mui/icons-material/CloudQueueRounded"
import CloudUploadRounded from "@mui/icons-material/CloudUploadRounded"
import PeopleAltRounded from "@mui/icons-material/PeopleAltRounded"
import type { JoiningSheet } from "@timecalendar/client-core/sync"
import type { ResponsiveSheetProps } from "@timecalendar/design/components"
import { isEmptySheet } from "../business/joiningSheet"

/** The symbol over the title of the question. */
export const joiningSymbol = (
  sheet: JoiningSheet,
): ResponsiveSheetProps["symbol"] => {
  if (isEmptySheet(sheet)) return { icon: <CloudQueueRounded /> }
  if (sheet.isFromOtherAccount)
    return { icon: <PeopleAltRounded />, tone: "warning" }
  return { icon: <CloudUploadRounded /> }
}
