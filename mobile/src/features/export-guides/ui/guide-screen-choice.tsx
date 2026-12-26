import {
  GUIDE_SCREENS,
  guideVariants,
} from "@timecalendar/client-core/import-recovery"
import { ScrollView, StyleSheet } from "react-native"

import { RootPage } from "@/design"
import { GuideChooser } from "@/features/calendar-sources/ui/repair/guide-chooser"
import { useRecoveryTexts } from "@/features/calendar-sources/ui/repair/use-recovery-texts"
import { Spacing } from "@/theme"

/**
 * Two screens of ADE, and two of Celcat, share a name, and students do not know
 * which one they have: they pick the picture that looks like theirs.
 */
export function GuideScreenChoice({
  providerSlug,
  onChoose,
}: {
  providerSlug: string
  onChoose: (providerSlug: string) => void
}) {
  const texts = useRecoveryTexts()
  return (
    <RootPage testID="export-guide-screens" lane="readable">
      {({ laneStyle }) => (
        <ScrollView contentContainerStyle={[laneStyle, styles.content]}>
          <GuideChooser
            choices={guideVariants(providerSlug).map(({ slug, guide }) => ({
              name: slug,
              words: texts.guides[guide].screen,
              screen: GUIDE_SCREENS[guide].screen,
            }))}
            onChoose={onChoose}
          />
        </ScrollView>
      )}
    </RootPage>
  )
}

const styles = StyleSheet.create({
  content: { paddingVertical: Spacing.four },
})
