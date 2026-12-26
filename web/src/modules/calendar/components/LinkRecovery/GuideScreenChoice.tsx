import {
  GUIDE_SCREENS,
  guideVariants,
} from "@timecalendar/client-core/import-recovery"
import { GuideChooserUI } from "./GuideChooserUI"
import { useRecoveryTexts } from "./useRecoveryTexts"

/** Which ADE, or which Celcat: students know their screen, not its name. */
export function GuideScreenChoice({
  guide,
  onChoose,
}: {
  guide: string
  onChoose: (slug: string) => void
}) {
  const texts = useRecoveryTexts()
  return (
    <GuideChooserUI
      choices={guideVariants(guide).map(({ slug, guide: steps }) => ({
        name: slug,
        words: texts.guides[steps].screen,
        screen: GUIDE_SCREENS[steps].screen,
      }))}
      onChoose={onChoose}
    />
  )
}
