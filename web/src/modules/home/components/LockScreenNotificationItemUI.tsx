import ExpandMoreRounded from "@mui/icons-material/ExpandMoreRounded"
import Box from "@mui/material/Box"
import Stack from "@mui/material/Stack"
import Typography from "@mui/material/Typography"
import { keyframes } from "@mui/material/styles"
import { BrandGlyph } from "@timecalendar/design/components"
import { useTranslation } from "react-i18next"

const notifArrive = keyframes`
  from { opacity: 0; transform: translateY(-16px) scale(0.97); }
  to { opacity: 1; transform: translateY(0) scale(1); }
`

export type NotificationPlatform = "ios" | "android"
export type NotificationItemKey = "moved" | "cancelled" | "added"

type LockScreenNotificationItemUIProps = {
  itemKey: NotificationItemKey
  platform: NotificationPlatform
  visible: boolean
  index: number
}

/** One lock-screen course-change notification styled for iOS or Android. */
export function LockScreenNotificationItemUI({
  itemKey,
  platform,
  visible,
  index,
}: LockScreenNotificationItemUIProps) {
  const { t } = useTranslation("home")
  const animSx = visible
    ? {
        opacity: 1,
        animation: `${notifArrive} 460ms cubic-bezier(0.2, 0.8, 0.2, 1) ${index * 420}ms backwards`,
        "@media (prefers-reduced-motion: reduce)": { animation: "none" },
      }
    : { opacity: 0 }

  if (platform === "android") {
    return (
      <Box
        sx={{
          borderRadius: "24px",
          backgroundColor: "#292D36",
          border: "1px solid rgba(255, 255, 255, 0.08)",
          px: 2.5,
          py: 2,
          color: "#F3F4F6",
          ...animSx,
        }}
      >
        <Stack
          direction="row"
          spacing={1.25}
          sx={{ alignItems: "center", mb: 0.75 }}
        >
          <BrandGlyph size={18} />
          <Typography
            component="span"
            sx={{
              fontSize: "0.75rem",
              fontWeight: 600,
              color: "rgba(255,255,255,0.74)",
            }}
          >
            {t("features.notifications.androidApp")}
          </Typography>
          <Typography
            component="span"
            sx={{ fontSize: "0.75rem", color: "rgba(255,255,255,0.74)" }}
          >
            {t(`features.notifications.items.${itemKey}.time`)}
          </Typography>
          <Box sx={{ flex: 1 }} />
          <ExpandMoreRounded
            aria-hidden
            sx={{ fontSize: 18, color: "rgba(255,255,255,0.6)" }}
          />
        </Stack>
        <Typography
          sx={{
            fontSize: "0.875rem",
            fontWeight: 700,
            lineHeight: 1.3,
            color: "#FFFFFF",
          }}
        >
          {t(`features.notifications.items.${itemKey}.title`)}
        </Typography>
        <Typography
          sx={{
            fontSize: "0.8125rem",
            lineHeight: 1.35,
            color: "rgba(255,255,255,0.78)",
            mt: 0.25,
          }}
        >
          {t(`features.notifications.items.${itemKey}.body`)}
        </Typography>
      </Box>
    )
  }

  return (
    <Box
      sx={{
        display: "flex",
        alignItems: "center",
        gap: 1.5,
        borderRadius: "20px",
        backgroundColor: "rgba(255, 255, 255, 0.94)",
        color: "#1C1B19",
        px: 2.25,
        py: 1.85,
        boxShadow: "0 4px 14px rgba(0, 0, 0, 0.18)",
        ...animSx,
      }}
    >
      <Box sx={{ flexShrink: 0, borderRadius: "7px", overflow: "hidden" }}>
        <BrandGlyph size={28} />
      </Box>
      <Box sx={{ minWidth: 0, flex: 1 }}>
        <Stack
          direction="row"
          spacing={1}
          sx={{ alignItems: "baseline", justifyContent: "space-between" }}
        >
          <Typography
            noWrap
            sx={{
              fontSize: "0.84rem",
              fontWeight: 750,
              lineHeight: 1.25,
              color: "#1C1B19",
            }}
          >
            {t(`features.notifications.items.${itemKey}.title`)}
          </Typography>
          <Typography
            component="span"
            sx={{ fontSize: "0.72rem", color: "#6B6A66", flexShrink: 0 }}
          >
            {t(`features.notifications.items.${itemKey}.time`)}
          </Typography>
        </Stack>
        <Typography
          sx={{
            fontSize: "0.8rem",
            lineHeight: 1.32,
            color: "#3F3E3B",
            mt: 0.25,
          }}
        >
          {t(`features.notifications.items.${itemKey}.body`)}
        </Typography>
      </Box>
    </Box>
  )
}
