import CloseRounded from "@mui/icons-material/CloseRounded"
import Box from "@mui/material/Box"
import IconButton from "@mui/material/IconButton"
import Link from "@mui/material/Link"
import Typography from "@mui/material/Typography"
import { useEffect, useRef, useState } from "react"
import { Trans, useTranslation } from "react-i18next"
import { AppButton, BrandGlyph } from "@timecalendar/design/components"
import {
  APP_STORE_URL,
  GOOGLE_PLAY_URL,
} from "@/modules/home/components/AppCTAs"
import {
  detectMobilePlatform,
  openAppOrStore,
  type MobilePlatform,
} from "../business/platform"

export const OPEN_IN_APP_DISMISSED_KEY = "tc_open_in_app_dismissed"

const readDismissed = () => {
  try {
    return window.sessionStorage.getItem(OPEN_IN_APP_DISMISSED_KEY) === "1"
  } catch {
    return false
  }
}

const storeDismissed = () => {
  try {
    window.sessionStorage.setItem(OPEN_IN_APP_DISMISSED_KEY, "1")
  } catch {
    // Storage blocked: the bar stays closed for this page view only.
  }
}

const currentPlatform = (): MobilePlatform | null =>
  typeof navigator === "undefined"
    ? null
    : detectMobilePlatform(navigator.userAgent, navigator.maxTouchPoints)

/**
 * The invitation to the mobile app above the public timetable: on phones a
 * banner that opens the app (or its store page), on desktop a quiet strip with
 * the store links. Dismissed for the rest of the browser session.
 */
export function OpenInAppBar() {
  const { t } = useTranslation("publicCalendar")
  const [dismissed, setDismissed] = useState(readDismissed)
  const [platform] = useState(currentPlatform)
  const cleanup = useRef<(() => void) | null>(null)
  useEffect(() => () => cleanup.current?.(), [])

  if (dismissed) return null

  const dismiss = () => {
    storeDismissed()
    setDismissed(true)
  }

  return (
    <Box
      role="region"
      aria-label={t("openInApp.region")}
      sx={(theme) => {
        const { palette } = theme.vars ?? theme
        return {
          flexShrink: 0,
          display: "flex",
          alignItems: "center",
          gap: 3,
          minHeight: platform ? 56 : 40,
          pl: { xs: 3, md: 4 },
          pr: 1,
          borderBottom: `1px solid ${palette.border.subtle}`,
          bgcolor: platform ? palette.bg.raised : palette.bg.sunken,
        }
      }}
    >
      {platform ? (
        <>
          <BrandGlyph size={32} />
          <Box sx={{ flex: 1, minWidth: 0 }}>
            <Typography variant="body2" sx={{ fontWeight: 700 }}>
              {t("openInApp.title")}
            </Typography>
            <Typography
              variant="caption"
              component="p"
              sx={{ color: "text.secondary", lineHeight: 1.3 }}
            >
              {platform === "ios"
                ? t("openInApp.onAppStore")
                : t("openInApp.onGooglePlay")}
            </Typography>
          </Box>
          <AppButton
            size="small"
            aria-label={t("openInApp.openLabel")}
            onClick={() => {
              cleanup.current?.()
              cleanup.current = openAppOrStore(platform)
            }}
          >
            {t("openInApp.open")}
          </AppButton>
        </>
      ) : (
        <Typography
          variant="caption"
          component="p"
          sx={{ flex: 1, minWidth: 0, color: "text.secondary" }}
        >
          <Trans
            t={t}
            i18nKey="openInApp.desktop"
            components={{
              appStore: (
                <Link
                  href={APP_STORE_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  sx={{ fontWeight: 650 }}
                />
              ),
              googlePlay: (
                <Link
                  href={GOOGLE_PLAY_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  sx={{ fontWeight: 650 }}
                />
              ),
            }}
          />
        </Typography>
      )}
      <IconButton
        size="small"
        aria-label={t("openInApp.dismiss")}
        onClick={dismiss}
      >
        <CloseRounded fontSize="small" />
      </IconButton>
    </Box>
  )
}
