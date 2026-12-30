import Constants from "expo-constants"

import { parseBackendEnvironmentCapability } from "@/config/backend-environment"

import type { GalleryModule } from "./types"

function isGalleryEnabled(): boolean {
  return (
    __DEV__ ||
    parseBackendEnvironmentCapability(
      Constants.expoConfig?.extra?.backendEnvironmentCapability,
    ) !== "production"
  )
}

let cachedModules: readonly GalleryModule[] | undefined

export function loadGalleryModules(): readonly GalleryModule[] {
  if (!isGalleryEnabled()) return []
  if (cachedModules !== undefined) return cachedModules
  /* eslint-disable @typescript-eslint/no-require-imports -- lazy dev/preview gallery registry so production cold start never evaluates 43 gallery fixtures */
  cachedModules = [
    require("@/design/layout/page-hero.gallery") as GalleryModule,
    require("@/design/layout/root-page.gallery") as GalleryModule,
    require("@/design/layout/adaptive-content.gallery") as GalleryModule,
    require("@/design/layout/keyboard-safe-action-layout.gallery") as GalleryModule,
    require("@/design/text/themed-text.gallery") as GalleryModule,
    require("@/design/text/themed-view.gallery") as GalleryModule,
    require("@/design/icon/icon.gallery") as GalleryModule,
    require("@/design/status/status-view.gallery") as GalleryModule,
    require("@/design/status/error-surfaces.gallery") as GalleryModule,
    require("@/design/feedback/suggestion.gallery") as GalleryModule,
    require("@/design/feedback/undo-banner.gallery") as GalleryModule,
    require("@/design/button/button.gallery") as GalleryModule,
    require("@/design/button/button-row.gallery") as GalleryModule,
    require("@/design/field/text-field.gallery") as GalleryModule,
    require("@/design/field/date-time-field.gallery") as GalleryModule,
    require("@/design/field/color-swatch-field.gallery") as GalleryModule,
    require("@/design/list/list-row.gallery") as GalleryModule,
    require("@/design/list/list-section.gallery") as GalleryModule,
    require("@/design/list/list-cell.gallery") as GalleryModule,
    require("@/design/list/form-row.gallery") as GalleryModule,
    require("@/design/list/plain-row.gallery") as GalleryModule,
    require("@/design/swipe/swipeable-row.gallery") as GalleryModule,
    require("@/design/list/separator.gallery") as GalleryModule,
    require("@/design/badge/badge.gallery") as GalleryModule,
    require("@/design/color-dot/color-dot.gallery") as GalleryModule,
    require("@/design/thumbnail/thumbnail.gallery") as GalleryModule,
    require("@/design/event-surface/event-surface.gallery") as GalleryModule,
    require("@/components/chrome/native-list.gallery") as GalleryModule,
    require("@/components/chrome/native-text-entry-dialog.gallery") as GalleryModule,
    require("@/components/chrome/native-list-numeric-editor.gallery") as GalleryModule,
    require("@/components/chrome/menu-view.gallery") as GalleryModule,
    require("@/components/chrome/ios-menu-row.gallery") as GalleryModule,
    require("@/components/chrome/ios-stepper.gallery") as GalleryModule,
    require("@/components/chrome/header-action.gallery") as GalleryModule,
    require("@/components/chrome/sheet-header.gallery") as GalleryModule,
    require("@/components/chrome/header-toolbar.gallery") as GalleryModule,
    require("@/components/chrome/floating-action.gallery") as GalleryModule,
    require("@/components/chrome/date-time-picker.gallery") as GalleryModule,
    require("@/components/chrome/android-round-days.gallery") as GalleryModule,
    require("@/components/chrome/android-number-field.gallery") as GalleryModule,
    require("@/components/chrome/android-select-field.gallery") as GalleryModule,
    require("@/components/chrome/glass-surface.gallery") as GalleryModule,
    require("@/theme/tokens.gallery") as GalleryModule,
  ]
  /* eslint-enable @typescript-eslint/no-require-imports */
  return cachedModules
}
