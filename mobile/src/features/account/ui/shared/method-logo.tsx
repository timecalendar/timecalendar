import { Image, type ImageSource } from "expo-image"
import { StyleSheet, View } from "react-native"

import { Icon } from "@/design"
import type { SignInMethod } from "@/features/account/data"
import { useColorScheme } from "@/hooks/use-color-scheme"
import {
  IconSize,
  IconTileGlyph,
  IconTileTones,
  ListGeometry,
  Radii,
  SignInBrands,
  useTheme,
} from "@/theme"

const APPLE_LOGO = require("@/assets/brand/sign-in/apple.svg") as ImageSource
const GOOGLE_LOGO = require("@/assets/brand/sign-in/google.svg") as ImageSource

/** The mark of a way to sign in. Words beside it always say the same. */
export function MethodLogo({
  method,
  size,
  color,
}: {
  method: SignInMethod
  size: number
  /** Of the marks that have one color only. */
  color?: string | undefined
}) {
  const theme = useTheme()
  const tint = color ?? theme.text
  if (method === "email")
    return (
      <Icon
        ios="envelope"
        android="mail"
        size={size}
        color={tint}
        scaling="fixed"
      />
    )
  return (
    <Image
      source={method === "apple" ? APPLE_LOGO : GOOGLE_LOGO}
      style={{ width: size, height: size }}
      {...(method === "apple" ? { tintColor: tint } : {})}
    />
  )
}

/** The same mark, in the place of a row's symbol. */
export function MethodTile({ method }: { method: SignInMethod }) {
  const theme = useTheme()
  const scheme = useColorScheme() === "dark" ? "dark" : "light"
  const colors =
    method === "email"
      ? { background: IconTileTones[scheme].blue, text: IconTileGlyph }
      : SignInBrands[method][scheme]
  return (
    <View
      style={[
        styles.tile,
        {
          backgroundColor: colors.background,
          borderColor: theme.separator,
          // Google asks for a white ground, which would vanish on the card.
          borderWidth: method === "google" ? StyleSheet.hairlineWidth : 0,
        },
      ]}
    >
      <MethodLogo method={method} size={IconSize.medium} color={colors.text} />
    </View>
  )
}

const styles = StyleSheet.create({
  tile: {
    width: ListGeometry.ios.leadingIconTile,
    height: ListGeometry.ios.leadingIconTile,
    borderRadius: Radii.small,
    alignItems: "center",
    justifyContent: "center",
  },
})
