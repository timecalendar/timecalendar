import ArrowBackRounded from "@mui/icons-material/ArrowBackRounded"
import { format } from "date-fns"
import { fr } from "date-fns/locale"
import { AppButton } from "@/design/components"
import { startOfCalendarWeek } from "../business/dateHelpers"

/**
 * Jumps out of an empty week toward the nearest week with courses, pointing
 * backward ("Revenir à la semaine du …") when the target is in the past.
 */
export function WeekJumpButtonUI({
  target,
  anchorDate,
  onJump,
}: {
  target: Date
  anchorDate: Date
  onJump: (date: Date) => void
}) {
  const isPast = target.getTime() < startOfCalendarWeek(anchorDate).getTime()
  const pattern =
    target.getFullYear() !== anchorDate.getFullYear() ? "d MMMM yyyy" : "d MMMM"
  const dateLabel = format(target, pattern, { locale: fr })

  if (isPast) {
    return (
      <AppButton
        variant="soft"
        startIcon={<ArrowBackRounded />}
        onClick={() => onJump(target)}
      >
        Revenir à la semaine du {dateLabel}
      </AppButton>
    )
  }

  return (
    <AppButton variant="soft" forward onClick={() => onJump(target)}>
      Aller à la semaine du {dateLabel}
    </AppButton>
  )
}
