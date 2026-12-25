import Box from "@mui/material/Box"
import Stack from "@mui/material/Stack"
import Typography from "@mui/material/Typography"
import {
  GUIDE_SCREENS,
  type LinkGuide,
  PICTURE_MARK_COLOR,
} from "@timecalendar/client-core/import-recovery"
import type { ReactNode } from "react"
import { GuidePictureUI } from "./GuidePictureUI"
import { useRecoveryTexts } from "./useRecoveryTexts"

/**
 * The steps to the link on one kind of site. All the words come first, so that
 * the last step is in sight; the pictures have the same numbers.
 */
export function LinkGuideUI({
  guide,
  openPage,
}: {
  guide: LinkGuide
  /** The first step always starts on that page. */
  openPage?: ReactNode
}) {
  const texts = useRecoveryTexts()
  const { steps, hint } = texts.guides[guide]
  return (
    <Stack spacing={4}>
      <Stack component="ol" spacing={2} sx={{ m: 0, p: 0, listStyle: "none" }}>
        {steps.map((step, index) => (
          <Stack
            key={step}
            component="li"
            direction="row"
            spacing={3}
            sx={{ alignItems: "flex-start" }}
          >
            <Box
              aria-hidden
              sx={{
                display: "grid",
                placeItems: "center",
                flexShrink: 0,
                width: 24,
                height: 24,
                borderRadius: 999,
                bgcolor: PICTURE_MARK_COLOR,
                color: "#fff",
                fontSize: 14,
                fontWeight: 700,
              }}
            >
              {index + 1}
            </Box>
            <Stack spacing={2} sx={{ flex: 1, minWidth: 0 }}>
              <Typography>{step}</Typography>
              {index === 0 && openPage && <Box sx={{ pb: 2 }}>{openPage}</Box>}
            </Stack>
          </Stack>
        ))}
      </Stack>
      {GUIDE_SCREENS[guide].pictures.map((picture) => (
        <GuidePictureUI key={picture} picture={picture} />
      ))}
      <Typography variant="body2" sx={{ color: "text.secondary" }}>
        {hint}
      </Typography>
    </Stack>
  )
}
