import ChevronRightRounded from "@mui/icons-material/ChevronRightRounded"
import ButtonBase from "@mui/material/ButtonBase"
import Box from "@mui/material/Box"
import Stack from "@mui/material/Stack"
import Typography from "@mui/material/Typography"
import {
  GUIDE_SCREENS,
  type LinkGuide,
} from "@timecalendar/client-core/import-recovery"
import { useId } from "react"
import { GuidePictureUI } from "./GuidePictureUI"
import { useRecoveryTexts } from "./useRecoveryTexts"

/** Asks which screen looks like the student's: nobody knows the name of theirs. */
export function GuideChooserUI({
  guides,
  onChoose,
}: {
  guides: readonly LinkGuide[]
  onChoose: (guide: LinkGuide) => void
}) {
  const texts = useRecoveryTexts()
  const titleId = useId()
  return (
    <Stack spacing={3}>
      <Typography variant="title" component="h3" id={titleId}>
        {texts.chooser.title}
      </Typography>
      <Box
        role="group"
        aria-labelledby={titleId}
        sx={{
          display: "grid",
          gridTemplateColumns: "repeat(2, minmax(0, 1fr))",
          gap: 3,
        }}
      >
        {guides.map((guide) => {
          const { screen } = GUIDE_SCREENS[guide]
          return (
            <ButtonBase
              key={guide}
              onClick={() => onChoose(guide)}
              sx={(theme) => {
                const { palette } = theme.vars ?? theme
                return {
                  display: "flex",
                  flexDirection: "column",
                  alignItems: "stretch",
                  justifyContent: "flex-start",
                  p: 2,
                  textAlign: "left",
                  border: 1,
                  borderColor: palette.border.default,
                  borderRadius: `${theme.design.radius.xl}px`,
                  gridColumn: screen ? undefined : "1 / -1",
                  "&:hover": { borderColor: palette.border.strong },
                  "&.Mui-focusVisible": {
                    outline: "2px solid",
                    outlineColor: palette.primary.main,
                    outlineOffset: 2,
                  },
                }
              }}
            >
              {screen && <GuidePictureUI picture={screen} decorative />}
              <Stack
                direction="row"
                spacing={1}
                sx={{ p: 2, pb: 1, pr: 0, pt: screen ? 2 : 1 }}
              >
                <Typography variant="body2" sx={{ fontWeight: 600, flex: 1 }}>
                  {texts.guides[guide].screen}
                </Typography>
                <ChevronRightRounded
                  aria-hidden
                  sx={{ color: "text.secondary", fontSize: 20 }}
                />
              </Stack>
            </ButtonBase>
          )
        })}
      </Box>
    </Stack>
  )
}
