import type { GuidePicture as GuidePictureName } from "@timecalendar/client-core/import-recovery"
import { Pressable, StyleSheet, View } from "react-native"

import { haptics, Icon, ThemedText, type ThemedTextProps } from "@/design"
import {
  ChevronMaxFontScale,
  IconSize,
  Radii,
  Spacing,
  useTheme,
} from "@/theme"

import { GuidePicture } from "./guide-picture"
import { useRecoveryTexts } from "./use-recovery-texts"

export type GuideChoice<Name extends string> = Readonly<{
  name: Name
  words: string
  /** Null for "another site". */
  screen: GuidePictureName | null
}>

/** Asks which screen looks like the student's: nobody knows the name of theirs. */
export function GuideChooser<Name extends string>({
  headingRef,
  choices,
  onChoose,
}: {
  headingRef?: ThemedTextProps["ref"]
  choices: readonly GuideChoice<Name>[]
  onChoose: (name: Name) => void
}) {
  const theme = useTheme()
  const texts = useRecoveryTexts()
  return (
    <View style={styles.block}>
      <ThemedText ref={headingRef} type="sectionTitle">
        {texts.chooser.title}
      </ThemedText>
      <View style={styles.grid}>
        {choices.map(({ name, words, screen }) => (
          <Pressable
            key={name}
            testID={`repair-link-screen-${name}`}
            accessibilityRole="button"
            accessibilityLabel={words}
            android_ripple={{ color: theme.ripple, foreground: true }}
            onPress={() => {
              haptics.selection()
              onChoose(name)
            }}
            style={({ pressed }) => [
              styles.choice,
              screen ? styles.half : styles.whole,
              { borderColor: theme.outline },
              pressed && { backgroundColor: theme.backgroundElement },
            ]}
          >
            {screen ? <GuidePicture picture={screen} decorative /> : null}
            <View style={styles.caption}>
              <ThemedText type="label" style={styles.words}>
                {words}
              </ThemedText>
              <Icon
                ios="chevron.right"
                android="chevron_right"
                size={IconSize.medium}
                color={theme.textSecondary}
                scaling="text"
                maxFontSizeMultiplier={ChevronMaxFontScale}
              />
            </View>
          </Pressable>
        ))}
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  block: { gap: Spacing.three },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: Spacing.twoHalf },
  choice: {
    padding: Spacing.two,
    gap: Spacing.two,
    borderWidth: 1,
    borderRadius: Radii.large,
    borderCurve: "continuous",
    overflow: "hidden",
  },
  // Two in a row whatever the width: the gap keeps a third one out.
  half: { flexBasis: "40%", flexGrow: 1 },
  whole: { flexBasis: "100%" },
  caption: {
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.one,
    paddingStart: Spacing.one,
    paddingVertical: Spacing.one,
  },
  words: { flex: 1 },
})
