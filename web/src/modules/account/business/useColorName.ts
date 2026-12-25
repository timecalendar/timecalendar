import { EVENT_COLORS } from "@timecalendar/client-core/events"
import { useTranslation } from "react-i18next"
import { SUBJECT_PALETTE } from "@/modules/calendar/business/subjectOverrides"

/** The name of a colour of our palettes; any other one is only "Colour". */
export function useColorName() {
  const { t } = useTranslation(["account", "calendar"])
  return (hex: string) => {
    const isIt = (color: { hex: string }) =>
      color.hex.toUpperCase() === hex.toUpperCase()
    const ofSubject = SUBJECT_PALETTE.find(isIt)
    if (ofSubject)
      return t(`subjects.colors.${ofSubject.name}`, { ns: "calendar" })
    const ofEvent = EVENT_COLORS.find(isIt)
    if (ofEvent)
      return t(`personalEvents.colors.${ofEvent.name}`, { ns: "calendar" })
    return t("compare.fields.color")
  }
}
