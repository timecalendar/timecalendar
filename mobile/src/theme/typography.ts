import { Platform, type TextProps, type TextStyle } from "react-native"

export type TypeVariant =
  | "largeTitle"
  | "title"
  | "title2"
  | "detailTitle"
  | "sectionTitle"
  | "headline"
  | "body"
  | "callout"
  | "label"
  | "footnote"
  | "caption"
  | "captionSmall"

export type TypeStep = {
  style: Pick<
    TextStyle,
    "fontSize" | "lineHeight" | "fontWeight" | "letterSpacing"
  >
  dynamicTypeRamp?: TextProps["dynamicTypeRamp"]
}

// No dynamicTypeRamp: the calendar renderer caps these with maxFontSizeMultiplier and
// relies on linear scaling to fit narrow tiles.
const denseSteps = {
  caption: { style: { fontSize: 12, lineHeight: 14, fontWeight: 600 } },
  captionSmall: { style: { fontSize: 11, lineHeight: 13, fontWeight: 400 } },
} satisfies Pick<Record<TypeVariant, TypeStep>, "caption" | "captionSmall">

// No letterSpacing on iOS: SF applies optical-size tracking itself.
const iosRamp = {
  largeTitle: {
    style: { fontSize: 34, lineHeight: 41, fontWeight: 700 },
    dynamicTypeRamp: "largeTitle",
  },
  title: {
    style: { fontSize: 28, lineHeight: 34, fontWeight: 700 },
    dynamicTypeRamp: "title1",
  },
  title2: {
    style: { fontSize: 22, lineHeight: 28, fontWeight: 700 },
    dynamicTypeRamp: "title2",
  },
  // The name of the one thing a page shows.
  detailTitle: {
    style: { fontSize: 28, lineHeight: 34, fontWeight: 700 },
    dynamicTypeRamp: "title1",
  },
  sectionTitle: {
    style: { fontSize: 20, lineHeight: 25, fontWeight: 600 },
    dynamicTypeRamp: "title3",
  },
  headline: {
    style: { fontSize: 17, lineHeight: 22, fontWeight: 600 },
    dynamicTypeRamp: "headline",
  },
  body: {
    style: { fontSize: 17, lineHeight: 22, fontWeight: 400 },
    dynamicTypeRamp: "body",
  },
  callout: {
    style: { fontSize: 16, lineHeight: 21, fontWeight: 400 },
    dynamicTypeRamp: "callout",
  },
  label: {
    style: { fontSize: 15, lineHeight: 20, fontWeight: 600 },
    dynamicTypeRamp: "subheadline",
  },
  footnote: {
    style: { fontSize: 13, lineHeight: 18, fontWeight: 400 },
    dynamicTypeRamp: "footnote",
  },
  ...denseSteps,
} satisfies Record<TypeVariant, TypeStep>

// The sizes of Material 3. Its tracking (0.15 to 0.5) is made for Roboto Flex at small
// sizes and reads as loose here, so these texts are drawn at 0 to 0.1. A label is medium,
// the strongest weight Material gives to a text of its size.
const androidRamp = {
  largeTitle: {
    style: { fontSize: 32, lineHeight: 40, fontWeight: 400, letterSpacing: 0 },
  },
  title: {
    style: {
      fontSize: 26,
      lineHeight: 32,
      fontWeight: 700,
      letterSpacing: -0.3,
    },
  },
  title2: {
    style: { fontSize: 24, lineHeight: 32, fontWeight: 400, letterSpacing: 0 },
  },
  // headlineMedium, in medium weight.
  detailTitle: {
    style: { fontSize: 28, lineHeight: 36, fontWeight: 500, letterSpacing: 0 },
  },
  sectionTitle: {
    style: { fontSize: 22, lineHeight: 28, fontWeight: 400, letterSpacing: 0 },
  },
  headline: {
    style: {
      fontSize: 16,
      lineHeight: 24,
      fontWeight: 500,
      letterSpacing: 0.1,
    },
  },
  body: {
    style: {
      fontSize: 16,
      lineHeight: 24,
      fontWeight: 400,
      letterSpacing: 0,
    },
  },
  callout: {
    style: {
      fontSize: 14,
      lineHeight: 20,
      fontWeight: 400,
      letterSpacing: 0,
    },
  },
  label: {
    style: {
      fontSize: 14,
      lineHeight: 19,
      fontWeight: 500,
      letterSpacing: 0,
    },
  },
  footnote: {
    style: {
      fontSize: 12,
      lineHeight: 16,
      fontWeight: 400,
      letterSpacing: 0.1,
    },
  },
  ...denseSteps,
} satisfies Record<TypeVariant, TypeStep>

export const TypeRamp: Readonly<Record<TypeVariant, TypeStep>> =
  Platform.select<Record<TypeVariant, TypeStep>>({
    ios: iosRamp,
    default: androidRamp,
  })
