import {
  type GuidePicture as GuidePictureName,
  pictureSize,
} from "@timecalendar/client-core/import-recovery"
import { Image } from "expo-image"
import { StyleSheet } from "react-native"

import { useColorScheme } from "@/hooks/use-color-scheme"
import { Radii, useTheme } from "@/theme"

import { GUIDE_PICTURES } from "./guide-pictures"
import { useRecoveryTexts } from "./use-recovery-texts"

/** One drawing of a school's screen. Next to its caption it is decorative. */
export function GuidePicture({
  picture,
  decorative = false,
}: {
  picture: GuidePictureName
  decorative?: boolean
}) {
  const theme = useTheme()
  const texts = useRecoveryTexts()
  const scheme = useColorScheme() === "dark" ? "dark" : "light"
  const { width, height } = pictureSize(picture)
  return (
    <Image
      testID={`guide-picture-${picture}`}
      source={GUIDE_PICTURES[picture][scheme]}
      contentFit="contain"
      accessible={!decorative}
      accessibilityRole="image"
      {...(decorative ? {} : { accessibilityLabel: texts.pictures[picture] })}
      style={[
        styles.picture,
        { aspectRatio: width / height, borderColor: theme.separator },
      ]}
    />
  )
}

const styles = StyleSheet.create({
  picture: {
    width: "100%",
    borderRadius: Radii.medium,
    borderCurve: "continuous",
    borderWidth: StyleSheet.hairlineWidth,
  },
})
