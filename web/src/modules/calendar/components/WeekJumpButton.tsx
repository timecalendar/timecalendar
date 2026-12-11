import { format } from "date-fns"
import { fr } from "date-fns/locale"
import { AppButton } from "@/design/components"

/** "Aller à la semaine du 14 décembre": the way out of an empty week. */
export function WeekJumpButton({
  target,
  onJump,
}: {
  target: Date
  onJump: (date: Date) => void
}) {
  return (
    <AppButton variant="soft" forward onClick={() => onJump(target)}>
      Aller à la semaine du {format(target, "d MMMM", { locale: fr })}
    </AppButton>
  )
}
