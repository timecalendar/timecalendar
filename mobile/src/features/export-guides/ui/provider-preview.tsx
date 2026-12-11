import { Image, type ImageSource } from "expo-image"
import { useState } from "react"
import { StyleSheet, View } from "react-native"

import { ThemedText } from "@/design"
import type { ExportGuideProvider } from "@/features/export-guides/data"
import { Radii, useTheme } from "@/theme"

import { PROVIDER_PREVIEW_SIZE } from "./provider-preview-size"

// Students recognise their timetable software by sight, not by name: each
// schematic is a still of the tool's own screen (the web assistant's picker
// art). They cover the providers the catalogue ships without a thumbnail; a
// catalogue thumbnail, when present, still wins.
const BUNDLED_PREVIEWS: Readonly<Partial<Record<string, ImageSource>>> = {
  ade: require("@/assets/images/export-guides/ade.png") as ImageSource,
  hplanning:
    require("@/assets/images/export-guides/hplanning.png") as ImageSource,
  celcat: require("@/assets/images/export-guides/celcat.png") as ImageSource,
}

type PreviewSource =
  | Readonly<{ key: string; remote: true; source: { uri: string } }>
  | Readonly<{ key: string; remote: false; source: ImageSource }>

function previewSources(provider: ExportGuideProvider): PreviewSource[] {
  const sources: PreviewSource[] = []
  const remote = provider.thumbnail?.url
  if (remote !== undefined && remote !== "")
    sources.push({ key: remote, remote: true, source: { uri: remote } })
  const bundled = BUNDLED_PREVIEWS[provider.slug]
  if (bundled !== undefined)
    sources.push({
      key: `bundled:${provider.slug}`,
      remote: false,
      source: bundled,
    })
  return sources
}

const decorative = {
  accessible: false,
  accessibilityElementsHidden: true,
  importantForAccessibility: "no-hide-descendants",
} as const

/**
 * A provider's visual preview: its catalogue thumbnail, else its bundled
 * schematic, else (both missing or broken) its monogram in the same tile.
 * Decorative: the row's label carries the provider's name.
 */
export function ProviderPreview({
  provider,
  testID,
  onThumbnailError,
}: {
  provider: ExportGuideProvider
  testID: string
  onThumbnailError: () => void
}) {
  const theme = useTheme()
  const [failed, setFailed] = useState<ReadonlySet<string>>(() => new Set())
  const current = previewSources(provider).find(({ key }) => !failed.has(key))

  return (
    <View
      {...decorative}
      testID={`${testID}-tile`}
      style={[
        styles.tile,
        {
          // Light-paper art sits on a white plate in both schemes, framed by
          // a hairline so it reads as deliberate on OLED black.
          backgroundColor: current ? theme.logoSurface : theme.primarySoft,
        },
      ]}
    >
      {current ? (
        <>
          <Image
            testID={testID}
            source={current.source}
            recyclingKey={current.key}
            // A remote logo of any shape fits inside the plate; the 4:3
            // schematics fill it.
            contentFit={current.remote ? "contain" : "cover"}
            onError={() => {
              setFailed((previous) => new Set(previous).add(current.key))
              if (current.remote) onThumbnailError()
            }}
            style={StyleSheet.absoluteFill}
          />
          {/* RN paints children above a view's own border, so the ring is an overlay. */}
          <View
            pointerEvents="none"
            style={[
              StyleSheet.absoluteFill,
              styles.ring,
              { borderColor: theme.separator },
            ]}
          />
        </>
      ) : (
        <ThemedText
          testID={`${testID}-monogram`}
          type="headline"
          // The letter is an image stand-in in a fixed tile; the row's
          // label carries the scalable name.
          // oxlint-disable-next-line local/no-restricted-syntax
          allowFontScaling={false}
          style={{ color: theme.onPrimarySoft }}
        >
          {provider.label.trim().charAt(0).toUpperCase()}
        </ThemedText>
      )}
    </View>
  )
}

const styles = StyleSheet.create({
  tile: {
    ...PROVIDER_PREVIEW_SIZE,
    borderRadius: Radii.medium,
    borderCurve: "continuous",
    overflow: "hidden",
    alignItems: "center",
    justifyContent: "center",
  },
  ring: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: Radii.medium,
    borderCurve: "continuous",
  },
})
