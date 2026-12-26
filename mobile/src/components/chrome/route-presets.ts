import type { NativeStackNavigationOptions } from "expo-router"
import { Platform } from "react-native"

// The blessed route presentations: a route's `options` come from one of these
// presets instead of hand-tuned `presentation` / sheet keys, so every pushed
// page, sheet and modal of the app opens the same way on each platform.
//
// pageRoute   — a pushed card. Large title on iOS only (Android has no large
//               title; the M3 top app bar stays compact).
// sheetRoute  — iOS formSheet with a grabber and a 24pt corner. Android either
//               keeps the bottom sheet (`android: "sheet"`) or takes a full-
//               screen modal (`android: "modal"`), the editor posture: a form
//               with a header Save does not belong in a draggable sheet there.
// modalRoute  — a full-screen modal on both platforms.
//
// The header stays shown on sheets and modals: SheetHeader / HeaderToolbar put
// Cancel / Save / the overflow menu in the native bar.

export type RoutePlatform = "ios" | "android"
export type SheetDetent = "medium" | "large" | "fit"

export const SheetCornerRadius = 24

const detents: Record<
  SheetDetent,
  NonNullable<NativeStackNavigationOptions["sheetAllowedDetents"]>
> = {
  medium: [0.5],
  large: [1],
  fit: "fitToContents",
}

function currentPlatform(): RoutePlatform {
  return Platform.OS === "ios" ? "ios" : "android"
}

export function pageRoute({
  largeTitle = false,
  platform = currentPlatform(),
}: {
  largeTitle?: boolean
  platform?: RoutePlatform
} = {}): NativeStackNavigationOptions {
  return {
    presentation: "card",
    headerShown: true,
    headerLargeTitleEnabled: platform === "ios" && largeTitle,
    headerBackButtonDisplayMode: "minimal",
  }
}

/**
 * The status bar of an iPhone, for every route of the root stack. iOS asks the page under
 * a sheet for it. Without a style of its own that page says "auto", which showed dark
 * glyphs on the dark theme for as long as a sheet was open. Android follows the app's own
 * `StatusBar`.
 */
export function statusBarRoute(
  scheme: "light" | "dark",
  platform = currentPlatform(),
): NativeStackNavigationOptions {
  if (platform === "android") return {}
  return { statusBarStyle: scheme === "dark" ? "light" : "dark" }
}

export function modalRoute(): NativeStackNavigationOptions {
  return { presentation: "fullScreenModal", headerShown: true }
}

export function sheetRoute({
  detent,
  android = "sheet",
  platform = currentPlatform(),
}: {
  detent: SheetDetent
  android?: "sheet" | "modal"
  platform?: RoutePlatform
}): NativeStackNavigationOptions {
  if (platform === "android" && android === "modal") return modalRoute()
  return {
    presentation: "formSheet",
    headerShown: true,
    sheetAllowedDetents: detents[detent],
    sheetGrabberVisible: true,
    sheetCornerRadius: SheetCornerRadius,
  }
}
