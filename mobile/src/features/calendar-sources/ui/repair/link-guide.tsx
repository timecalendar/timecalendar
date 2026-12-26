import {
  GUIDE_SCREENS,
  LINK_GUIDES,
  type LinkGuide as LinkGuideName,
  PICTURE_MARK_COLOR,
} from "@timecalendar/client-core/import-recovery"
import type { ReactNode } from "react"
import { StyleSheet, View } from "react-native"

import { Button, ThemedText } from "@/design"
import { useFocusOnChange } from "@/hooks/use-focus-on-change"
import { Radii, Spacing } from "@/theme"

import { GuideChooser } from "./guide-chooser"
import { GuidePicture } from "./guide-picture"
import { useRecoveryTexts } from "./use-recovery-texts"

/**
 * All the words come first, so that the last step is in sight; the pictures
 * have the same numbers.
 */
function Steps({
  guide,
  openPage,
}: {
  guide: LinkGuideName
  openPage: ReactNode
}) {
  const texts = useRecoveryTexts()
  const { steps, hint } = texts.guides[guide]
  return (
    <>
      <View style={styles.steps}>
        {steps.map((step, index) => (
          <View key={step} style={styles.step}>
            <View style={styles.number}>
              <ThemedText
                type="label"
                tone="onPrimary"
                maxFontSizeMultiplier={1.2}
              >
                {index + 1}
              </ThemedText>
            </View>
            <View style={styles.words}>
              <ThemedText>{step}</ThemedText>
              {index === 0 ? openPage : null}
            </View>
          </View>
        ))}
      </View>
      {GUIDE_SCREENS[guide].pictures.map((picture) => (
        <GuidePicture key={picture} picture={picture} />
      ))}
      <ThemedText type="callout" tone="secondary">
        {hint}
      </ThemedText>
    </>
  )
}

/** The steps for the student's site, or the question that finds which one it is. */
export function LinkGuide({
  guides,
  openPage,
  onChange,
}: {
  /** One: its steps. Several: the screens to choose from. */
  guides: readonly LinkGuideName[]
  /** The button to the page of the school, when we know it. */
  openPage: ReactNode
  onChange: (guides: readonly LinkGuideName[]) => void
}) {
  const texts = useRecoveryTexts()
  const [guide, another] = guides
  const headingRef = useFocusOnChange(guides.join(" "))
  if (!guide || another)
    return (
      <View style={styles.block}>
        {openPage}
        <GuideChooser
          headingRef={headingRef}
          choices={guides.map((name) => ({
            name,
            words: texts.guides[name].screen,
            screen: GUIDE_SCREENS[name].screen,
          }))}
          onChoose={(name) => onChange([name])}
        />
      </View>
    )
  return (
    <View style={styles.block}>
      <ThemedText ref={headingRef} type="sectionTitle">
        {texts.where}
      </ThemedText>
      <Steps guide={guide} openPage={openPage} />
      <Button
        variant="text"
        testID="repair-link-other-screen"
        label={texts.chooser.change}
        icon={{ ios: "chevron.right", android: "chevron_right" }}
        iconPosition="trailing"
        onPress={() => onChange(LINK_GUIDES)}
        style={styles.change}
      />
    </View>
  )
}

const NUMBER = 24

const styles = StyleSheet.create({
  block: { gap: Spacing.three },
  steps: { gap: Spacing.three },
  step: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: Spacing.twoHalf,
  },
  number: {
    minWidth: NUMBER,
    height: NUMBER,
    borderRadius: Radii.pill,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: PICTURE_MARK_COLOR,
  },
  words: { flex: 1, alignItems: "flex-start", gap: Spacing.twoHalf },
  // The words start where those above do.
  change: { alignSelf: "flex-start", marginStart: -Spacing.twoHalf },
})
