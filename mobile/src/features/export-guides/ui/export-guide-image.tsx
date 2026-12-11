import { Image } from "expo-image"
import { router } from "expo-router"
import { useState } from "react"
import { useTranslation } from "react-i18next"
import { Pressable, StyleSheet, View } from "react-native"

import { ErrorNotice, haptics, ThemedText } from "@/design"
import type { ExportGuideImage as ExportGuideImageValue } from "@/features/export-guides/data"
import { Motion, Radii, Spacing, useTheme } from "@/theme"

import { exportGuideAspectRatio } from "./export-guide-aspect-ratio"

export function ExportGuideImage({
  image,
  testID,
  onFailure,
}: {
  image: ExportGuideImageValue
  testID: string
  onFailure?: () => void
}) {
  const { t } = useTranslation()
  const theme = useTheme()
  const [failed, setFailed] = useState(false)
  const [loaded, setLoaded] = useState(false)
  const fail = () => {
    setFailed(true)
    onFailure?.()
  }

  return (
    <View style={styles.block}>
      {failed ? (
        <View
          testID={`${testID}-placeholder`}
          style={[
            styles.frame,
            styles.placeholder,
            { backgroundColor: theme.backgroundElement },
          ]}
        >
          <ErrorNotice compact message={t("exportGuide.imageUnavailable")} />
          <ThemedText tone="secondary">{image.altText}</ThemedText>
        </View>
      ) : (
        // Tap to zoom: the full-screen viewer is a modal route with a native
        // Close, so it gets the platform's own presentation and dismiss.
        <Pressable
          testID={`${testID}-zoom`}
          accessibilityRole="imagebutton"
          accessibilityLabel={image.altText}
          accessibilityHint={t("exportGuide.image.zoomHint")}
          accessibilityState={{ disabled: !loaded, busy: !loaded }}
          disabled={!loaded}
          onPress={() => {
            haptics.selection()
            router.push({
              pathname: "/export-guide-image",
              params: {
                url: image.url,
                alt: image.altText,
                width: String(image.width),
                height: String(image.height),
              },
            })
          }}
          style={({ pressed }) => [
            styles.frame,
            {
              aspectRatio: exportGuideAspectRatio(image),
              backgroundColor: theme.backgroundElement,
            },
            pressed && styles.pressed,
          ]}
        >
          <Image
            testID={testID}
            source={{ uri: image.url }}
            contentFit="contain"
            transition={Motion.fast}
            accessible={false}
            onLoad={() => setLoaded(true)}
            onError={fail}
            style={StyleSheet.absoluteFill}
          />
          {loaded ? null : (
            // Skeleton: the reserved frame in the placeholder fill until the
            // bytes land, the image then cross-fades over it.
            <View
              testID={`${testID}-skeleton`}
              style={[
                StyleSheet.absoluteFill,
                { backgroundColor: theme.backgroundElement },
              ]}
            />
          )}
        </Pressable>
      )}
      {image.caption === undefined ? null : (
        <ThemedText type="small" tone="secondary">
          {image.caption}
        </ThemedText>
      )}
    </View>
  )
}

const styles = StyleSheet.create({
  block: { gap: Spacing.two },
  frame: {
    width: "100%",
    borderRadius: Radii.medium,
    borderCurve: "continuous",
    overflow: "hidden",
  },
  pressed: { opacity: 0.85 },
  placeholder: {
    minHeight: 180,
    alignItems: "center",
    justifyContent: "center",
    gap: Spacing.two,
    padding: Spacing.four,
  },
})
