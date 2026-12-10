import { Image } from "expo-image"
import { router, Stack, useLocalSearchParams } from "expo-router"
import { useTranslation } from "react-i18next"
import { ScrollView, StyleSheet } from "react-native"

import { SheetHeader } from "@/components/chrome"
import { RootPage, StatusView } from "@/design"

import { exportGuideAspectRatio } from "./export-guide-aspect-ratio"

const VIEWER_MAX_ZOOM = 4

type ViewerParams = {
  url?: string | string[]
  alt?: string | string[]
  width?: string | string[]
  height?: string | string[]
}

const single = (value: string | string[] | undefined): string | undefined =>
  Array.isArray(value) ? value[0] : value

const dimension = (value: string | string[] | undefined): number => {
  const parsed = Number(single(value))
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 0
}

// The full-screen export-guide image (tap-to-zoom from a guide page): a
// full-screen modal route with the native xmark Close and, on iOS, the
// ScrollView's native pinch-to-zoom. Only an https image is drawn: the route is
// deep-linkable, so its parameters are untrusted.
export default function ExportGuideImageViewerScreen() {
  const { t } = useTranslation()
  const params = useLocalSearchParams<ViewerParams>()
  const url = single(params.url)
  const safeUrl = url?.startsWith("https://") === true ? url : null
  const alt = single(params.alt) ?? ""
  const aspectRatio = exportGuideAspectRatio({
    width: dimension(params.width),
    height: dimension(params.height),
  })

  return (
    <>
      <Stack.Screen options={{ title: "" }} />
      <SheetHeader
        testID="export-guide-image-viewer-header"
        cancel={{
          label: t("exportGuide.image.close"),
          onPress: () => router.back(),
        }}
      />
      <RootPage testID="export-guide-image-viewer" lane="fullBleed">
        {() =>
          safeUrl === null ? (
            <StatusView
              kind="error"
              presentation="screen"
              testID="export-guide-image-viewer-unavailable"
              title={t("exportGuide.imageUnavailable")}
            />
          ) : (
            <ScrollView
              testID="export-guide-image-viewer-scroll"
              style={styles.fill}
              contentContainerStyle={styles.content}
              maximumZoomScale={VIEWER_MAX_ZOOM}
              minimumZoomScale={1}
              centerContent
              bouncesZoom
              showsHorizontalScrollIndicator={false}
              showsVerticalScrollIndicator={false}
            >
              <Image
                testID="export-guide-image-viewer-image"
                source={{ uri: safeUrl }}
                contentFit="contain"
                accessibilityRole="image"
                accessibilityLabel={alt}
                style={[styles.image, { aspectRatio }]}
              />
            </ScrollView>
          )
        }
      </RootPage>
    </>
  )
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  content: { flexGrow: 1, justifyContent: "center" },
  image: { width: "100%" },
})
