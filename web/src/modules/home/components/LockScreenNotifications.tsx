import Box from "@mui/material/Box"
import Stack from "@mui/material/Stack"
import Typography from "@mui/material/Typography"
import type { SxProps, Theme } from "@mui/material/styles"
import { useEffect, useRef, useState, useSyncExternalStore } from "react"
import { useTranslation } from "react-i18next"
import {
  LockScreenNotificationItemUI,
  type NotificationItemKey,
  type NotificationPlatform,
} from "./LockScreenNotificationItemUI"

type SxItem = Exclude<SxProps<Theme>, ReadonlyArray<unknown>>
const toSxArray = (sx?: SxProps<Theme>): ReadonlyArray<SxItem> =>
  sx ? (Array.isArray(sx) ? (sx as ReadonlyArray<SxItem>) : [sx as SxItem]) : []

const NOTIF_KEYS: readonly NotificationItemKey[] = [
  "moved",
  "cancelled",
  "added",
]

const subscribeNoop = () => () => {}

function getClientPlatform(): NotificationPlatform {
  if (
    typeof navigator !== "undefined" &&
    /android/i.test(navigator.userAgent)
  ) {
    return "android"
  }
  return "ios"
}

const phoneShellSx = {
  position: "relative",
  width: "100%",
  maxWidth: 400,
  mx: "auto",
  borderRadius: "42px 42px 0 0",
  border: "6px solid #232328",
  borderBottom: 0,
  backgroundColor: "#1B1F27",
  color: "#FFFFFF",
  px: { xs: 2.5, sm: 3 },
  pt: 2,
  pb: { xs: 4, sm: 5 },
  boxShadow:
    "0 4px 10px rgba(20, 20, 22, 0.16), 0 24px 48px -18px rgba(20, 20, 22, 0.42)",
  overflow: "hidden",
} as const

const statusBarSx = {
  alignItems: "center",
  justifyContent: "space-between",
  px: 2,
  mb: 2.5,
  fontSize: "0.75rem",
  fontWeight: 700,
  letterSpacing: "0.01em",
} as const

const signalIconSx = {
  width: 12,
  height: 8,
  borderRadius: "2px",
  border: "1.5px solid rgba(255,255,255,0.85)",
  position: "relative",
  "&::after": {
    content: '""',
    position: "absolute",
    inset: "1px",
    backgroundColor: "#FFFFFF",
  },
} as const

const batteryShellSx = {
  width: 20,
  height: 10,
  borderRadius: "3px",
  border: "1.5px solid rgba(255,255,255,0.85)",
  p: "1.5px",
  display: "flex",
} as const

const clockSx = {
  fontSize: { xs: "3.1rem", sm: "3.5rem" },
  fontWeight: 800,
  lineHeight: 1,
  letterSpacing: "-0.04em",
  color: "#FFFFFF",
  fontVariantNumeric: "tabular-nums",
} as const

/**
 * Cropped top half of an iOS or Android lock screen whose course-change
 * notifications arrive in sequence when scrolled into view.
 */
export function LockScreenNotifications({ sx }: { sx?: SxProps<Theme> }) {
  const { t } = useTranslation("home")
  const platform = useSyncExternalStore<NotificationPlatform>(
    subscribeNoop,
    getClientPlatform,
    () => "ios",
  )
  const [visible, setVisible] = useState(
    () => typeof IntersectionObserver === "undefined",
  )
  const containerRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    const el = containerRef.current
    if (!el || typeof IntersectionObserver === "undefined") {
      return
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setVisible(true)
          observer.disconnect()
        }
      },
      { threshold: 0.2 },
    )
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  return (
    <Box ref={containerRef} sx={[phoneShellSx, ...toSxArray(sx)]}>
      <Stack direction="row" sx={statusBarSx}>
        <span>9:41</span>
        <Box
          aria-hidden
          sx={
            platform === "ios"
              ? {
                  width: 88,
                  height: 24,
                  borderRadius: "999px",
                  backgroundColor: "#000000",
                }
              : {
                  width: 14,
                  height: 14,
                  borderRadius: "50%",
                  backgroundColor: "#000000",
                }
          }
        />
        <Stack direction="row" spacing={0.75} sx={{ alignItems: "center" }}>
          <Box aria-hidden sx={signalIconSx} />
          <Box aria-hidden sx={batteryShellSx}>
            <Box
              sx={{ flex: 1, borderRadius: "1px", backgroundColor: "#FFFFFF" }}
            />
          </Box>
        </Stack>
      </Stack>

      <Stack
        spacing={0.25}
        sx={{ alignItems: "center", textAlign: "center", mb: 3.5 }}
      >
        <Typography
          component="p"
          sx={{
            fontSize: "0.875rem",
            fontWeight: 600,
            color: "rgba(255, 255, 255, 0.82)",
          }}
        >
          {platform === "ios"
            ? t("features.notifications.lockDate")
            : t("features.notifications.lockDateShort")}
        </Typography>
        <Typography component="p" sx={clockSx}>
          09:41
        </Typography>
      </Stack>

      <Stack spacing={1.5}>
        {NOTIF_KEYS.map((key, index) => (
          <LockScreenNotificationItemUI
            key={key}
            itemKey={key}
            platform={platform}
            visible={visible}
            index={index}
          />
        ))}
      </Stack>
    </Box>
  )
}
