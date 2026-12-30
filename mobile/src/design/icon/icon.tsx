import * as Font from "expo-font"
import {
  type SFSymbol,
  SymbolView,
  type SymbolViewProps,
  type SymbolWeight,
} from "expo-symbols"
import materialSymbols from "expo-symbols/androidWeights/regular"
import { useSyncExternalStore } from "react"
import { Platform, Text, useWindowDimensions, View } from "react-native"

import { MATERIAL_GLYPHS, type MaterialGlyph } from "./icon-glyphs"

export type { MaterialGlyph }

/**
 * `text`: the icon sits beside or inside text and grows with the OS font scale
 * (up to `maxFontSizeMultiplier`), so its container must not fix its size.
 * `fixed`: standalone chrome that keeps its design size at every text size.
 */
export type IconScaling =
  | { scaling: "fixed" }
  | { scaling: "text"; maxFontSizeMultiplier?: number }

export type IconProps = {
  ios?: SFSymbol
  android?: MaterialGlyph
  size: number
  color: string
  /**
   * What a filled symbol cuts out, such as the plus of `plus.circle.fill`. Without it the
   * plus is see-through and takes the color of the page, which a dark page makes unreadable.
   */
  iosCutoutColor?: string
  iosWeight?: SymbolWeight
  testID?: string
} & IconScaling

const decorative = {
  accessible: false,
  accessibilityElementsHidden: true,
  importantForAccessibility: "no-hide-descendants",
} as const

// Hoisted once so Android icons never allocate a fresh font map per render.
const MATERIAL_SYMBOLS_FONT = {
  [materialSymbols.name]: materialSymbols.font,
} as const

const HAS_FONT_PRELOAD =
  typeof Font.loadAsync === "function" && typeof Font.isLoaded === "function"

let materialFontLoaded = false
let materialFontPromise: Promise<void> | undefined
const materialFontListeners = new Set<() => void>()

function ensureMaterialFontLoaded(): void {
  if (!HAS_FONT_PRELOAD || materialFontLoaded || materialFontPromise) return
  if (Font.isLoaded(materialSymbols.name)) {
    materialFontLoaded = true
    return
  }
  materialFontPromise = Font.loadAsync(MATERIAL_SYMBOLS_FONT).then(
    () => {
      materialFontLoaded = true
      for (const listener of [...materialFontListeners]) listener()
    },
    () => {
      materialFontPromise = undefined
    },
  )
}

function subscribeMaterialFont(listener: () => void): () => void {
  ensureMaterialFontLoaded()
  if (materialFontLoaded) return () => {}
  materialFontListeners.add(listener)
  return () => {
    materialFontListeners.delete(listener)
  }
}

function getMaterialFontLoaded(): boolean {
  if (!materialFontLoaded && HAS_FONT_PRELOAD) {
    materialFontLoaded = Font.isLoaded(materialSymbols.name)
  }
  return materialFontLoaded
}

if (Platform.OS === "android") {
  ensureMaterialFontLoaded()
}

function usePreloadedMaterialFont(): boolean {
  return useSyncExternalStore(subscribeMaterialFont, getMaterialFontLoaded)
}

function useFallbackMaterialFont(): boolean {
  const [loaded] = Font.useFonts(MATERIAL_SYMBOLS_FONT)
  return loaded
}

const useMaterialFontLoaded = HAS_FONT_PRELOAD
  ? usePreloadedMaterialFont
  : useFallbackMaterialFont

function symbolColors({
  color,
  iosCutoutColor,
}: IconProps): Pick<SymbolViewProps, "type" | "tintColor" | "colors"> {
  return iosCutoutColor === undefined
    ? { tintColor: color }
    : { type: "palette", colors: [iosCutoutColor, color] }
}

export function Icon(props: IconProps) {
  if (props.scaling === "fixed") {
    return <ResolvedIcon props={props} box={props.size} />
  }
  return <TextScaledIcon props={props} />
}

function TextScaledIcon({
  props,
}: {
  props: Extract<IconProps, { scaling: "text" }>
}) {
  const { fontScale } = useWindowDimensions()
  const box =
    props.size * Math.min(fontScale, props.maxFontSizeMultiplier ?? Infinity)
  return <ResolvedIcon props={props} box={box} />
}

function ResolvedIcon({ props, box }: { props: IconProps; box: number }) {
  if (Platform.OS === "ios") {
    if (props.ios === undefined) return null
    return (
      <SymbolView
        {...decorative}
        name={props.ios}
        size={box}
        {...symbolColors(props)}
        {...(props.iosWeight !== undefined ? { weight: props.iosWeight } : {})}
        {...(props.testID !== undefined ? { testID: props.testID } : {})}
      />
    )
  }

  if (props.android === undefined) return null
  return (
    <MaterialIcon
      glyph={props.android}
      size={props.size}
      box={box}
      color={props.color}
      scaling={props}
      testID={props.testID}
    />
  )
}

// expo-symbols draws Android glyphs as a font-scaled Text inside a fixed
// `size` box, so the glyph outgrows and clips its box at large font scales.
function MaterialIcon({
  glyph,
  size,
  box,
  color,
  scaling,
  testID,
}: {
  glyph: MaterialGlyph
  size: number
  box: number
  color: string
  scaling: IconScaling
  testID: string | undefined
}) {
  const loaded = useMaterialFontLoaded()
  return (
    <View
      {...decorative}
      testID={testID}
      style={{
        width: box,
        height: box,
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      {loaded && (
        <Text
          {...(scaling.scaling === "fixed"
            ? // A fixed icon is a glyph drawn like an image: it keeps its
              // design size below the default text size too.
              // oxlint-disable-next-line local/no-restricted-syntax
              { allowFontScaling: false }
            : { maxFontSizeMultiplier: scaling.maxFontSizeMultiplier })}
          style={{
            fontFamily: materialSymbols.name,
            color,
            fontSize: size,
            lineHeight: size,
          }}
        >
          {String.fromCharCode(MATERIAL_GLYPHS[glyph])}
        </Text>
      )}
    </View>
  )
}
